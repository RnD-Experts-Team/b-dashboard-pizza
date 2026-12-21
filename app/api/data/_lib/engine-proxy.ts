import { NextRequest, NextResponse } from "next/server";
import {
  errorResponse,
  fetchWithTimeout,
  getAuthorizationHeader,
  isRetryableStatus,
  requireAuthorization,
} from "@/app/api/_lib/auth";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Perfect Day BFF → LC_PIZZA_DATA `/engine/**`: the store side             */
/*  (`stores/{store}/tasks/**`, `stores/{store}/cash-settings`), approvals    */
/*  and Task review (`approvals`, `oversight/**`), and the head side (task    */
/*  templates, triggers, help, busy days, cash settings).                     */
/*                                                                            */
/*  Upstream: Data (`DATA_API_URL`, the same env chain as the other Data      */
/*  routes). The caller's bearer is forwarded as is, so every write is        */
/*  attributed to the person who made it. A 422 keeps Data's whole body       */
/*  (`errors`, `missing`, `code`), because "Done" and a failed check are      */
/*  answered through it; a 409 (task no longer open) keeps its status. Only   */
/*  GETs are retried: a write that timed out may have landed, and a step save */
/*  supersedes the previous result, so twice would be wrong.                  */
/* ────────────────────────────────────────────────────────────────────────── */

const DATA_BASE_URL =
  process.env.DATA_API_URL ||
  process.env.NEXT_PUBLIC_DATA_API_URL ||
  "https://data.lcportal.cloud/api";

const DEFAULT_READ_TIMEOUT_MS = 15_000;
const READ_TIMEOUT_MS = Number(process.env.DATA_TIMEOUT_MS) || DEFAULT_READ_TIMEOUT_MS;
/** A step save can carry several photos or a video (up to 50 MB each). */
const UPLOAD_TIMEOUT_MS = 120_000;
const READ_RETRIES = 2;
const RETRY_BASE_MS = 500;
const BACKOFF_FACTOR = 2;

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_TOO_MANY = 429;
const HTTP_BAD_GATEWAY = 502;
const HTTP_UNAVAILABLE = 503;
const HTTP_GATEWAY_TIMEOUT = 504;
const HTTP_NO_CONTENT = 204;
const MS_PER_SECOND = 1_000;

// A store number, task id or step id: accepts "03795-00012" and "42", rejects "../x" and "a b".
// Tester: https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9_-%5D%7B1%2C64%7D%24&testString=03795-00012
const SEGMENT_RE = /^[A-Za-z0-9_-]{1,64}$/;
// A numeric row id: accepts "42", rejects "abc" and "4/2".
// Tester: https://regex101.com/?flavor=javascript&regex=%5E%5Cd%2B%24&testString=42
const ID_RE = /^\d+$/;
// A calendar day: accepts "2026-12-03", rejects "12/03/2026".
// Tester: https://regex101.com/?flavor=javascript&regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2026-12-03
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isSegment = (value: string | undefined): value is string => !!value && SEGMENT_RE.test(value);
export const isIsoDate = (value: string | null | undefined): value is string => !!value && DATE_RE.test(value);

/** A 400 for a malformed path segment, or null when it is fine. */
export function invalidSegment(value: string | undefined, name: string): NextResponse | null {
  if (isSegment(value)) return null;
  return errorResponse("INVALID_REQUEST", `Invalid ${name}.`, HTTP_BAD_REQUEST, { param: name });
}

/** A 400 for an id that is not a number (templates, help items, busy days), or null when it is fine. */
export function invalidId(value: string | undefined, name: string): NextResponse | null {
  if (value && ID_RE.test(value)) return null;
  return errorResponse("INVALID_REQUEST", `Invalid ${name}.`, HTTP_BAD_REQUEST, { param: name });
}

/** A 400 when `from` or `to` is not a YYYY-MM-DD day, or null when both are fine. */
export function invalidRange(request: NextRequest): NextResponse | null {
  const { searchParams } = new URL(request.url);
  const invalid = (["from", "to"] as const).find((name) => !isIsoDate(searchParams.get(name)));
  if (!invalid) return null;
  return errorResponse("INVALID_REQUEST", `${invalid} must be a date in YYYY-MM-DD format.`, HTTP_BAD_REQUEST, { param: invalid });
}

const seg = (v: string) => encodeURIComponent(v);

/** Upstream paths, relative to DATA_API_URL. */
export const ENGINE = {
  tasks: (store: string) => `/engine/stores/${seg(store)}/tasks`,
  range: (store: string) => `/engine/stores/${seg(store)}/tasks/range`,
  report: (store: string) => `/engine/stores/${seg(store)}/tasks/report`,
  task: (store: string, id: string) => `/engine/stores/${seg(store)}/tasks/${seg(id)}`,
  step: (store: string, id: string, step: string) =>
    `/engine/stores/${seg(store)}/tasks/${seg(id)}/steps/${seg(step)}`,
  action: (store: string, id: string, action: "complete" | "skip" | "reopen" | "snooze" | "approve" | "reject" | "cancel") =>
    `/engine/stores/${seg(store)}/tasks/${seg(id)}/${action}`,
  stepHistory: (store: string, id: string, step: string) =>
    `/engine/stores/${seg(store)}/tasks/${seg(id)}/steps/${seg(step)}/history`,
  // "Leave a task": the handovers the caller left (list, create) and one of them (edit, withdraw).
  handovers: (store: string) => `/engine/stores/${seg(store)}/handovers`,
  handover: (store: string, id: string) => `/engine/stores/${seg(store)}/handovers/${seg(id)}`,
  // Approvals and Task review (oversight). `all` = the store-less twin for "review all tasks".
  approvals: () => "/engine/approvals",
  oversight: () => "/engine/oversight",
  oversightTasks: () => "/engine/oversight/tasks",
  oversightAll: () => "/engine/oversight/all",
  oversightAllTasks: () => "/engine/oversight/all/tasks",
  cashSettings: (store: string) => `/engine/stores/${seg(store)}/cash-settings`,
  employeeRatings: (store: string, employee: string) => `/engine/stores/${seg(store)}/employees/${seg(employee)}/ratings`,
  // Head side. Ids are numeric (see invalidId); the store number is a segment.
  templates: () => "/engine/task-templates",
  template: (id: string) => `/engine/task-templates/${seg(id)}`,
  templateHelp: (id: string) => `/engine/task-templates/${seg(id)}/help`,
  templateRestore: (id: string) => `/engine/task-templates/${seg(id)}/restore`,
  templateTriggers: (id: string) => `/engine/task-templates/${seg(id)}/triggers`,
  templateTriggersPreview: (id: string) => `/engine/task-templates/${seg(id)}/triggers/preview`,
  triggerMetrics: () => "/engine/trigger-metrics",
  help: (id: string) => `/engine/task-help/${seg(id)}`,
  busyDays: () => "/engine/busy-days",
  busyDay: (id: string) => `/engine/busy-days/${seg(id)}`,
  allCashSettings: () => "/engine/cash-settings",
  storeCashSettings: (store: string) => `/engine/cash-settings/${seg(store)}`,
  allSupplierSchedules: () => "/engine/supplier-schedules",
  storeSupplierSchedules: (store: string) => `/engine/supplier-schedules/${seg(store)}`,
} as const;

interface UpstreamBody {
  message?: string;
  error?: { message?: string } | string;
  errors?: unknown;
  missing?: unknown;
  code?: unknown;
}

async function readBody(res: Response): Promise<UpstreamBody> {
  try {
    const parsed: unknown = await res.json();
    return parsed && typeof parsed === "object" ? (parsed as UpstreamBody) : {};
  } catch {
    return {};
  }
}

function messageOf(body: UpstreamBody, fallback: string): string {
  if (typeof body.error === "string") return body.error;
  return body.message || body.error?.message || fallback;
}

function busy(code: "RATE_LIMITED" | "SERVICE_BUSY", message: string, status: number, retryAfter: string | null) {
  const res = errorResponse(code, message, status, retryAfter ? { retryAfter: Number(retryAfter) || retryAfter } : undefined);
  if (retryAfter) res.headers.set("Retry-After", retryAfter);
  return res;
}

async function mapFailure(res: Response): Promise<NextResponse> {
  const body = await readBody(res);
  const retryAfter = res.headers.get("Retry-After");
  const failures: Record<number, () => NextResponse> = {
    [HTTP_BAD_REQUEST]: () => errorResponse("INVALID_REQUEST", messageOf(body, "The request was not accepted."), HTTP_BAD_REQUEST),
    [HTTP_UNAUTHORIZED]: () => errorResponse("NOT_AUTHENTICATED", messageOf(body, "Your session has expired."), HTTP_UNAUTHORIZED),
    [HTTP_FORBIDDEN]: () =>
      errorResponse("FORBIDDEN", messageOf(body, "You do not have permission to access this resource."), HTTP_FORBIDDEN),
    [HTTP_NOT_FOUND]: () => errorResponse("NOT_FOUND", messageOf(body, "Not found."), HTTP_NOT_FOUND),
    [HTTP_CONFLICT]: () => errorResponse("VALIDATION_ERROR", messageOf(body, "This task is no longer open."), HTTP_CONFLICT),
    [HTTP_UNPROCESSABLE]: () =>
      errorResponse("VALIDATION_ERROR", messageOf(body, ""), HTTP_UNPROCESSABLE, {
        errors: body.errors ?? {},
        missing: Array.isArray(body.missing) ? body.missing : undefined,
        code: typeof body.code === "string" ? body.code : undefined,
      }),
    [HTTP_TOO_MANY]: () => busy("RATE_LIMITED", "Too many requests. Please wait.", HTTP_TOO_MANY, retryAfter),
    [HTTP_UNAVAILABLE]: () =>
      busy("SERVICE_BUSY", "The Data service is busy. Please try again in a moment.", HTTP_UNAVAILABLE, retryAfter),
    [HTTP_GATEWAY_TIMEOUT]: () => errorResponse("TIMEOUT", "The Data service did not answer in time.", HTTP_GATEWAY_TIMEOUT),
  };
  const known = failures[res.status];
  if (known) return known();
  return errorResponse("UPSTREAM_ERROR", `The Data service returned an error (${res.status}).`, HTTP_BAD_GATEWAY);
}

async function okResponse(res: Response): Promise<NextResponse> {
  if (res.status === HTTP_NO_CONTENT) {
    return new NextResponse(null, { status: HTTP_NO_CONTENT, headers: { "Cache-Control": "no-store" } });
  }
  const text = await res.text();
  return new NextResponse(text || "{}", {
    status: res.status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

const isAbort = (err: unknown): boolean => err instanceof Error && err.name === "AbortError";

interface ProxyOptions {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Forward the request body: JSON as JSON, multipart with its boundary. */
  body?: boolean;
  /** Query string to send; defaults to the incoming request's own. */
  search?: string;
}

async function getWithRetry(url: string, init: RequestInit, signal: AbortSignal, attempt = 0): Promise<Response> {
  const retry = async (): Promise<Response> => {
    await new Promise((resolve) => setTimeout(resolve, RETRY_BASE_MS * BACKOFF_FACTOR ** attempt));
    return getWithRetry(url, init, signal, attempt + 1);
  };
  try {
    const res = await fetchWithTimeout(url, init, READ_TIMEOUT_MS, signal);
    if (!isRetryableStatus(res.status) || attempt >= READ_RETRIES) return res;
    return await retry();
  } catch (err) {
    if (isAbort(err) || attempt >= READ_RETRIES) throw err;
    return retry();
  }
}

/** Forwards one request to the Data engine and maps the answer. */
export async function proxyEngine(
  request: NextRequest,
  upstreamPath: string,
  { method, body = false, search }: ProxyOptions,
): Promise<NextResponse> {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: getAuthorizationHeader(request) ?? "",
  };

  let payload: BodyInit | undefined;
  let multipart = false;
  if (body) {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      multipart = true;
      payload = await request.arrayBuffer();
      headers["Content-Type"] = contentType; // keeps the boundary
    } else {
      try {
        payload = JSON.stringify(await request.json());
      } catch {
        return errorResponse("INVALID_REQUEST", "Invalid JSON body.", HTTP_BAD_REQUEST);
      }
      headers["Content-Type"] = "application/json";
    }
  }

  const query = search ?? new URL(request.url).search;
  const url = `${DATA_BASE_URL}${upstreamPath}${query}`;
  const timeoutMs = multipart ? UPLOAD_TIMEOUT_MS : READ_TIMEOUT_MS;

  try {
    const res =
      method === "GET"
        ? await getWithRetry(url, { method, headers, cache: "no-store" }, request.signal)
        : await fetchWithTimeout(url, { method, headers, body: payload, cache: "no-store" }, timeoutMs);
    if (!res.ok) return await mapFailure(res);
    return await okResponse(res);
  } catch (err) {
    if (isAbort(err)) {
      return errorResponse("TIMEOUT", `The Data service did not answer within ${timeoutMs / MS_PER_SECOND}s.`, HTTP_GATEWAY_TIMEOUT);
    }
    return errorResponse("NETWORK_ERROR", "Unable to reach the Data service.", HTTP_UNAVAILABLE);
  }
}
