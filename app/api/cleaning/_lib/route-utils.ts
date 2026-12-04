import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthorization,
  getAuthorizationHeader,
  isRetryableStatus,
} from "@/app/api/_lib/auth";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Configuration                                                             */
/*                                                                            */
/*  All cleaning endpoints proxy to the AuditApp/QA backend under /cleaning.  */
/*  Base = QA_API_URL (server-only override) || NEXT_PUBLIC_QA_API_URL.       */
/* ────────────────────────────────────────────────────────────────────────── */

const QA_BASE_URL = (
  process.env.QA_API_URL ||
  process.env.NEXT_PUBLIC_QA_API_URL ||
  "https://qa.lcportal.cloud/api"
).replace(/\/+$/, "");

/** Root for every cleaning call, e.g. `${CLEANING_BASE_URL}/tasks` */
export const CLEANING_BASE_URL = `${QA_BASE_URL}/cleaning`;

const QA_API_TOKEN = process.env.QA_API_TOKEN;
export const UPSTREAM_TIMEOUT_MS = Number(process.env.QA_TIMEOUT_MS) || 15_000;
export const MAX_RETRIES = 2;
const RETRY_BASE_MS = 500;

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
} as const;

/* ────────────────────────────────────────────────────────────────────────── */
/*  Errors                                                                    */
/* ────────────────────────────────────────────────────────────────────────── */

export type ErrorCode =
  | "MISSING_PARAM"
  | "INVALID_PARAM"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "UPSTREAM_ERROR"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "RATE_LIMITED"
  | "VALIDATION_ERROR"
  | "INTERNAL_ERROR";

export function errorResponse(
  code: ErrorCode,
  message: string,
  status: number,
  details?: Record<string, unknown>
) {
  return NextResponse.json(
    { success: false, error: { code, message, ...(details && { details }) } },
    { status, headers: JSON_HEADERS }
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Auth                                                                      */
/* ────────────────────────────────────────────────────────────────────────── */

export { requireAuthorization };

/** Prefer a server-only token if configured; else forward the client token. */
export function upstreamAuth(request: NextRequest): string {
  return QA_API_TOKEN
    ? `Bearer ${QA_API_TOKEN}`
    : getAuthorizationHeader(request) ?? "";
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Fetch utilities                                                           */
/* ────────────────────────────────────────────────────────────────────────── */

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number = UPSTREAM_TIMEOUT_MS,
  retries: number = MAX_RETRIES
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(url, init, timeoutMs);
      // Retry only on 5xx (not 503) / network; never on 4xx.
      if (!isRetryableStatus(res.status)) return res;
      lastError = new Error(`Upstream ${res.status}`);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (lastError.name === "AbortError")
        lastError = new Error("Upstream request timed out");
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, RETRY_BASE_MS * Math.pow(2, attempt)));
    }
  }
  throw lastError ?? new Error("All retries exhausted");
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Header builders                                                           */
/* ────────────────────────────────────────────────────────────────────────── */

/** Same shape the maintenance/QA proxies validate against. */
const STORE_ID_HEADER_RE = /^[a-zA-Z0-9_-]{1,32}$/;

/**
 * Pass through the client's store-scope hint, when present and well-formed.
 *
 * Endpoints whose URL carries no store (e.g. GET /cleaning/evaluations) need
 * this so the backend's store-scoped auth rule can resolve the store for a
 * store_manager. Validated rather than forwarded blind — it reaches an
 * authorization decision upstream, so a malformed value is dropped instead of
 * being passed along.
 */
function storeIdHeader(request: NextRequest): Record<string, string> {
  const raw = request.headers.get("x-store-id");
  if (!raw) return {};
  const value = raw.trim();
  return STORE_ID_HEADER_RE.test(value) ? { "X-Store-Id": value } : {};
}

export function jsonHeaders(request: NextRequest): HeadersInit {
  const auth = upstreamAuth(request);
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...(auth && { Authorization: auth }),
    ...storeIdHeader(request),
  };
}

export function getHeaders(request: NextRequest): HeadersInit {
  const auth = upstreamAuth(request);
  return {
    Accept: "application/json",
    ...(auth && { Authorization: auth }),
    ...storeIdHeader(request),
  };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Response mappers                                                          */
/* ────────────────────────────────────────────────────────────────────────── */

function mapUpstreamError(status: number, rawText: string): NextResponse {
  let parsed: Record<string, unknown> | undefined;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    /* non-JSON body */
  }
  const upstreamMessage =
    (parsed?.message as string | undefined) ??
    ((parsed?.error as { message?: string } | undefined)?.message);

  switch (status) {
    case 401:
      return errorResponse(
        "UNAUTHORIZED",
        upstreamMessage || "Authentication failed for the cleaning API.",
        401,
        parsed ? { upstream: parsed } : undefined
      );
    case 403:
      return errorResponse(
        "FORBIDDEN",
        upstreamMessage || "You do not have permission to perform this action.",
        403
      );
    case 404:
      return errorResponse(
        "NOT_FOUND",
        upstreamMessage || "The requested resource was not found.",
        404
      );
    case 422:
      return errorResponse(
        "VALIDATION_ERROR",
        upstreamMessage || "Validation failed.",
        422,
        parsed ? { upstream: parsed } : undefined
      );
    case 429:
      return errorResponse(
        "RATE_LIMITED",
        upstreamMessage || "Too many requests. Please wait before trying again.",
        429
      );
    default:
      // Preserve the real upstream message (e.g. Laravel's "The DELETE method
      // is not supported for this route…" on a 405, or an exception message on
      // a 500) instead of a generic "(status)." — that text is what actually
      // explains the failure and needs to reach the toast, not just dev logs.
      return errorResponse(
        "UPSTREAM_ERROR",
        upstreamMessage || `The cleaning API returned an error (${status}).`,
        // 5xx from upstream → genuinely a bad gateway. 4xx we didn't special-case
        // (e.g. 400/405/409) → pass the real status through so it isn't
        // misreported as a gateway problem.
        status >= 500 ? 502 : status,
        { upstreamStatus: status, upstreamMessage, upstream: parsed }
      );
  }
}

function mapCatch(error: unknown): NextResponse {
  const message = error instanceof Error ? error.message : "Unknown error";
  if (message.includes("timed out") || message.includes("abort")) {
    return errorResponse(
      "TIMEOUT",
      `The cleaning API did not respond within ${UPSTREAM_TIMEOUT_MS / 1_000}s. Please try again.`,
      504
    );
  }
  return errorResponse(
    "NETWORK_ERROR",
    "Unable to reach the cleaning API. Please check your connection and try again.",
    503
  );
}

/** Turn an upstream Response into the module's standard NextResponse. */
async function toNextResponse(response: Response): Promise<NextResponse> {
  const text = await response.text();
  if (response.ok) {
    // validate JSON (empty body → wrap as {data:null})
    if (!text.trim()) {
      return new NextResponse(JSON.stringify({ data: null }), {
        status: response.status,
        headers: JSON_HEADERS,
      });
    }
    try {
      JSON.parse(text);
    } catch {
      return errorResponse("UPSTREAM_ERROR", "Upstream returned invalid JSON.", 502);
    }
    return new NextResponse(text, {
      status: response.status,
      headers: JSON_HEADERS,
    });
  }
  return mapUpstreamError(response.status, text);
}

/**
 * Forward a request to the cleaning backend and return a JSON NextResponse.
 * Passes through successful bodies verbatim; maps errors to the standard shape.
 */
export async function forwardJson(
  targetUrl: string,
  init: RequestInit,
  /** `retries: 0` for a write that is NOT idempotent (it would be done twice by
   *  a retry that follows a 5xx arriving after the upstream already saved it). */
  options?: { retries?: number }
): Promise<NextResponse> {
  try {
    const response = await fetchWithRetry(
      targetUrl,
      init,
      UPSTREAM_TIMEOUT_MS,
      options?.retries ?? MAX_RETRIES
    );
    return await toNextResponse(response);
  } catch (error) {
    return mapCatch(error);
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Large uploads (proof photos + videos, up to ~200 MB)                      */
/* ────────────────────────────────────────────────────────────────────────── */

/** A 200 MB video over a slow link takes minutes — far past the 15 s JSON cap. */
export const UPLOAD_TIMEOUT_MS = Number(process.env.QA_UPLOAD_TIMEOUT_MS) || 10 * 60_000;

/**
 * Stream a multipart upload straight through to the cleaning backend.
 *
 * Unlike `request.formData()` + rebuilding the form, this never holds the file
 * in this server's memory (a 180 MB video would otherwise sit in it twice), and
 * the browser's own `Content-Type` — boundary included — is forwarded as is.
 *
 * Deliberately NOT retried: a retry would have to re-send hundreds of MB, and a
 * "5xx" that arrives after the upstream already stored the file would store it
 * a second time. A failed upload surfaces to the user, who can try again.
 *
 * If the browser gives up (closes the dialog, loses connection) the abort
 * propagates, so the upstream isn't left reading a body that will never end.
 */
export async function forwardUpload(
  targetUrl: string,
  request: NextRequest
): Promise<NextResponse> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!request.body || !/^multipart\/form-data/i.test(contentType)) {
    return errorResponse("INVALID_PARAM", "Expected a multipart/form-data upload.", 400);
  }

  const headers = new Headers(getHeaders(request));
  headers.set("Content-Type", contentType);
  const contentLength = request.headers.get("content-length");
  // Lets the upstream (PHP behind a proxy) see an ordinary sized request rather
  // than a chunked one, which many setups refuse or buffer badly.
  if (contentLength) headers.set("Content-Length", contentLength);

  try {
    const response = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: request.body,
      // Required by Node's fetch whenever the body is a stream.
      duplex: "half",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(UPLOAD_TIMEOUT_MS)]),
    } as RequestInit & { duplex: "half" });
    return await toNextResponse(response);
  } catch (error) {
    // `mapCatch` would say the API "did not respond within 15s" — wrong for an
    // upload that was allowed ten minutes.
    if (error instanceof Error && error.name === "TimeoutError") {
      return errorResponse(
        "TIMEOUT",
        "The upload took too long and was stopped. Try a shorter video or a faster connection.",
        504
      );
    }
    return mapCatch(error);
  }
}
