import { NextRequest, NextResponse } from "next/server";
import {
  errorResponse,
  fetchWithTimeout,
  getAuthorizationHeader,
  requireAuthorization,
  type AuthErrorCode,
} from "@/app/api/_lib/auth";
import { invalidId, invalidSegment, isIsoDate } from "@/app/api/data/_lib/engine-proxy";
import { parseDay } from "@/lib/kpi/periods";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Store and manager KPI: BFF → LC_PIZZA_DATA (`DATA_API_URL`). docs/KPI.md  */
/*                                                                            */
/*  Its own proxy next to `engine-proxy.ts` because the KPI differs in three  */
/*  ways: a first load of a whole period takes longer than 15 s; a 503 means  */
/*  "Hiring or Screens isn't answering" and its message must reach the page   */
/*  as it is; and nothing is retried here, since the reads allow only about   */
/*  20 loads a minute per user. The caller's own bearer is always forwarded   */
/*  (never DATA_API_TOKEN), so access and authorship are the person's.        */
/* ────────────────────────────────────────────────────────────────────────── */

const DATA_BASE_URL = (
  process.env.DATA_API_URL ||
  process.env.NEXT_PUBLIC_DATA_API_URL ||
  "https://data.lcportal.cloud/api"
).replace(/\/+$/, "");

const READ_TIMEOUT_MS = Math.max(Number(process.env.DATA_TIMEOUT_MS) || 0, 60_000);
const WRITE_TIMEOUT_MS = 30_000;
/** Dispute files: several, up to 50 MB each. */
const UPLOAD_TIMEOUT_MS = 10 * 60_000;

const seg = encodeURIComponent;

/** Upstream paths, relative to DATA_API_URL. The only place they are written. */
export const KPI = {
  store: (store: string, year: string, period: string) => `/stores/${seg(store)}/kpi/${year}/${period}`,
  storeDisputes: (store: string) => `/stores/${seg(store)}/score-disputes`,
  disputes: () => "/score-disputes",
  decision: (id: string) => `/score-disputes/${id}/decision`,
  period: (year: string, period: string) => `/kpi/${year}/${period}`,
  periodPart: (year: string, period: string, part: PeriodPart) => `/kpi/${year}/${period}/${part}`,
  flexDays: () => "/kpi/flex-days",
  flexDay: (id: string) => `/kpi/flex-days/${id}`,
  weekManagers: (week: string, store: string) => `/kpi/weeks/${week}/stores/${seg(store)}/managers`,
  people: () => "/kpi/people",
} as const;

type PeriodPart = "flex-suggestions" | "weeks" | "store-of-month" | "doublers" | "payments";

const YEAR_RE = /^\d{4}$/;
const PERIOD_RE = /^(?:[1-9]|1[0-3])$/;

export function invalidPeriod(year: string, period: string): NextResponse | null {
  if (YEAR_RE.test(year) && PERIOD_RE.test(period)) return null;
  return errorResponse("INVALID_REQUEST", "Invalid year or period.", 400);
}

export function invalidWeek(week: string): NextResponse | null {
  return isIsoDate(week) && parseDay(week) ? null : errorResponse("INVALID_REQUEST", "Invalid week.", 400);
}

export { invalidId, invalidSegment };

interface UpstreamBody {
  message?: unknown;
  error?: unknown;
  errors?: unknown;
}

async function readBody(res: Response): Promise<UpstreamBody> {
  try {
    const parsed: unknown = await res.json();
    return parsed && typeof parsed === "object" ? (parsed as UpstreamBody) : {};
  } catch {
    return {};
  }
}

/** The upstream's own sentence, whichever of the usual shapes it used. */
function saidBy({ message, error }: UpstreamBody): string {
  if (typeof message === "string" && message.trim()) return message;
  if (typeof error === "string") return error;
  const nested = error && typeof error === "object" ? (error as { message?: unknown }).message : null;
  return typeof nested === "string" ? nested : "";
}

/** Statuses whose upstream message is written for people and is passed on. */
const PASSED_ON: Record<number, { code: AuthErrorCode; fallback: string }> = {
  400: { code: "INVALID_REQUEST", fallback: "The request was not accepted." },
  401: { code: "NOT_AUTHENTICATED", fallback: "Your session has expired." },
  403: { code: "FORBIDDEN", fallback: "You do not have access to this." },
  404: { code: "NOT_FOUND", fallback: "Not found." },
  409: { code: "VALIDATION_ERROR", fallback: "This can't be done right now." },
  413: { code: "VALIDATION_ERROR", fallback: "The files are too large." },
  422: { code: "VALIDATION_ERROR", fallback: "Some of the values are not valid." },
  429: { code: "RATE_LIMITED", fallback: "Too many requests. Please wait a moment." },
  503: { code: "SERVICE_BUSY", fallback: "The scores can't be worked out right now. Please try again." },
  504: { code: "TIMEOUT", fallback: "The Data service did not answer in time." },
};

async function mapFailure(res: Response): Promise<NextResponse> {
  const known = PASSED_ON[res.status];
  if (!known) {
    // A 500 can carry an exception (SQL, file paths): never shown to people.
    return errorResponse("UPSTREAM_ERROR", `The Data service returned an error (${res.status}).`, 502);
  }
  const body = await readBody(res);
  const out = errorResponse(
    known.code,
    saidBy(body) || known.fallback,
    res.status,
    body.errors ? { errors: body.errors } : undefined,
  );
  const retryAfter = res.headers.get("Retry-After");
  if (retryAfter) out.headers.set("Retry-After", retryAfter);
  return out;
}

async function okResponse(res: Response): Promise<NextResponse> {
  const text = await res.text();
  if (text.trim()) {
    try {
      JSON.parse(text);
    } catch {
      return errorResponse("UPSTREAM_ERROR", "The Data service sent an unreadable answer.", 502);
    }
  }
  return new NextResponse(text.trim() ? text : "{}", {
    status: res.status === 204 ? 200 : res.status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function mapThrown(err: unknown): NextResponse {
  const name = err instanceof Error ? err.name : "";
  if (name === "AbortError" || name === "TimeoutError") {
    return errorResponse("TIMEOUT", "The Data service did not answer in time.", 504);
  }
  return errorResponse("NETWORK_ERROR", "Unable to reach the Data service.", 502);
}

interface ProxyOptions {
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Forward the caller's JSON body. Without it no body is sent. */
  body?: boolean;
  /** A write that works out a whole period first: it gets as long as reading one. */
  slow?: boolean;
  /** Query to send upstream, already chosen by the route ("?page=1"). */
  search?: string;
}

/** Forwards one JSON request to the Data API with the caller's own token. Never retried. */
export async function proxyKpi(
  request: NextRequest,
  path: string,
  { method, body = false, slow = false, search = "" }: ProxyOptions,
): Promise<NextResponse> {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: getAuthorizationHeader(request) ?? "",
  };
  let payload: string | undefined;
  if (body) {
    try {
      payload = JSON.stringify(await request.json());
    } catch {
      return errorResponse("INVALID_REQUEST", "Invalid JSON body.", 400);
    }
    headers["Content-Type"] = "application/json";
  }

  const reading = method === "GET";
  try {
    const res = await fetchWithTimeout(
      `${DATA_BASE_URL}${path}${search}`,
      { method, headers, body: payload, cache: "no-store" },
      reading || slow ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS,
      // A read nobody waits for any more is dropped; a write is left to finish.
      reading ? request.signal : undefined,
    );
    return res.ok ? await okResponse(res) : await mapFailure(res);
  } catch (err) {
    return mapThrown(err);
  }
}

/**
 * Streams a dispute with its files straight through: the browser's own multipart
 * body and boundary, never held in this server's memory and never sent twice.
 */
export async function proxyKpiUpload(request: NextRequest, path: string): Promise<NextResponse> {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const contentType = request.headers.get("content-type") ?? "";
  if (!request.body || !/^multipart\/form-data/i.test(contentType)) {
    return errorResponse("INVALID_REQUEST", "Expected a multipart/form-data body.", 400);
  }
  const headers = new Headers({
    Accept: "application/json",
    Authorization: getAuthorizationHeader(request) ?? "",
    "Content-Type": contentType,
  });
  const length = request.headers.get("content-length");
  if (length) headers.set("Content-Length", length);

  try {
    const res = await fetch(`${DATA_BASE_URL}${path}`, {
      method: "POST",
      headers,
      body: request.body,
      duplex: "half", // Node's fetch needs it for a streamed body
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(UPLOAD_TIMEOUT_MS)]),
    } as RequestInit & { duplex: "half" });
    return res.ok ? await okResponse(res) : await mapFailure(res);
  } catch (err) {
    return mapThrown(err);
  }
}
