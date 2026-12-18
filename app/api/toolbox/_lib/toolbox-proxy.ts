import { NextRequest, NextResponse } from "next/server";
import { errorResponse, requireAuthorization } from "@/app/api/_lib/auth";

/**
 * Shared upstream plumbing for the ToolboxPizza BFF routes (workbooks).
 *
 * Same shape as app/api/_lib/hiring-proxy.ts: one fetch path, one timeout, the
 * 204 null-body guard, and the upstream status + body passed back VERBATIM.
 * Verbatim matters here more than anywhere: the workbook API's errors carry
 * `error.code`, `error.capped_by`, `error.allowed` and the force-delete counts,
 * and the UI explains every refusal from those fields.
 *
 * TOOLBOX_API_URL already includes `/api/v1`.
 */

export const TOOLBOX_BASE_URL = (
  process.env.TOOLBOX_API_URL ||
  process.env.NEXT_PUBLIC_TOOLBOX_API_URL ||
  "https://toolboxtesting.lcportal.cloud/api/v1"
).replace(/\/+$/, "");

export const TOOLBOX_TIMEOUT_MS = Number(process.env.TOOLBOX_TIMEOUT_MS) || 20_000;
/** Uploads (up to 10 files x 10 MB on tickets) get a longer leash than JSON calls. */
export const TOOLBOX_UPLOAD_TIMEOUT_MS = Number(process.env.TOOLBOX_UPLOAD_TIMEOUT_MS) || 120_000;

/** Store codes look like "03795-00001". Guard before they reach a URL. */
const STORE_CODE_RE = /^[a-zA-Z0-9_-]{1,32}$/;
/** Numeric ids only — anything else is a client bug, not an upstream 404. */
const ID_RE = /^\d{1,12}$/;

async function proxyFetch(
  url: string,
  init: RequestInit,
  timeoutMs: number = TOOLBOX_TIMEOUT_MS,
  clientSignal?: AbortSignal,
): Promise<NextResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // The browser gave up (its own timeout, a closed tab): stop the upstream call too.
  if (clientSignal) {
    if (clientSignal.aborted) controller.abort();
    else clientSignal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  try {
    const upstream = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    clearTimeout(timer);

    const isNullBody =
      upstream.status === 204 || upstream.status === 205 || upstream.status === 304;
    const body = isNullBody ? null : await upstream.text();

    const headers: Record<string, string> = {
      "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      "Cache-Control": "no-store",
    };
    // A 503 "Auth server unavailable" (and a 429) say how long to wait: pass it on.
    const retryAfter = upstream.headers.get("Retry-After");
    if (retryAfter) headers["Retry-After"] = retryAfter;

    return new NextResponse(body, { status: upstream.status, headers });
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof DOMException && err.name === "AbortError") {
      return errorResponse("TIMEOUT", "The toolbox service took too long to answer.", 504);
    }
    // Server-side only: the cause (ENOTFOUND, ECONNREFUSED, a TLS failure) is
    // what you need to fix a wrong TOOLBOX_API_URL, and it never reaches the client.
    const cause = (err as { cause?: { code?: string; message?: string } })?.cause;
    console.error(
      `[toolbox-proxy] ${init.method} ${url} failed:`,
      cause?.code ?? cause?.message ?? (err instanceof Error ? err.message : err),
    );
    return errorResponse("UPSTREAM_ERROR", "Could not reach the toolbox service.", 502);
  }
}

/** Validate every dynamic segment; returns a 400 response on the first bad one. */
export function checkSegments(segments: {
  store?: string;
  ids?: string[];
}): NextResponse | null {
  if (segments.store !== undefined && !STORE_CODE_RE.test(segments.store)) {
    return errorResponse("INVALID_REQUEST", "Invalid store code.", 400);
  }
  for (const id of segments.ids ?? []) {
    if (!ID_RE.test(id)) {
      return errorResponse("INVALID_REQUEST", "Invalid id.", 400);
    }
  }
  return null;
}

function authHeader(request: NextRequest): string {
  return request.headers.get("authorization") ?? "";
}

/**
 * GET with the incoming query string forwarded verbatim. `append`, not `set`,
 * so `filter[40]=…` keys and repeated params survive untouched.
 */
export async function toolboxGet(request: NextRequest, path: string): Promise<NextResponse> {
  const denied = requireAuthorization(request);
  if (denied) return denied;

  const url = new URL(`${TOOLBOX_BASE_URL}${path}`);
  request.nextUrl.searchParams.forEach((value, key) => url.searchParams.append(key, value));

  return proxyFetch(url.toString(), {
    method: "GET",
    headers: { Authorization: authHeader(request), Accept: "application/json" },
  });
}

export interface ToolboxPostOptions {
  /** Upstream timeout; defaults to `TOOLBOX_TIMEOUT_MS`. */
  timeoutMs?: number;
  /** Abort the upstream call when the browser aborts its request. */
  forwardAbort?: boolean;
}

/** JSON POST passthrough. Every update in this API is a POST. */
export async function toolboxPost(
  request: NextRequest,
  path: string,
  options: ToolboxPostOptions = {},
): Promise<NextResponse> {
  const denied = requireAuthorization(request);
  if (denied) return denied;

  const body = await request.text();
  return proxyFetch(
    `${TOOLBOX_BASE_URL}${path}`,
    {
      method: "POST",
      headers: {
        Authorization: authHeader(request),
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: body || "{}",
    },
    options.timeoutMs ?? TOOLBOX_TIMEOUT_MS,
    options.forwardAbort ? request.signal : undefined,
  );
}

/**
 * Raw POST passthrough — JSON or multipart/form-data. The bytes and the
 * incoming Content-Type go through verbatim so a multipart boundary survives
 * (re-parsing the form here would lose it). Same approach as
 * app/api/_lib/hiring-proxy.ts proxyMultipart. Used by the ticket routes that
 * accept `files[]`.
 */
export async function toolboxPostRaw(request: NextRequest, path: string): Promise<NextResponse> {
  const denied = requireAuthorization(request);
  if (denied) return denied;

  const contentType = request.headers.get("content-type") || "application/json";
  const body = await request.arrayBuffer();
  const isJson = contentType.includes("application/json");

  return proxyFetch(
    `${TOOLBOX_BASE_URL}${path}`,
    {
      method: "POST",
      headers: {
        Authorization: authHeader(request),
        Accept: "application/json",
        "Content-Type": contentType,
      },
      body: body.byteLength > 0 ? body : isJson ? "{}" : body,
    },
    isJson ? TOOLBOX_TIMEOUT_MS : TOOLBOX_UPLOAD_TIMEOUT_MS,
  );
}

/** DELETE, query string forwarded (folder delete takes `?force=true`). */
export async function toolboxDelete(request: NextRequest, path: string): Promise<NextResponse> {
  const denied = requireAuthorization(request);
  if (denied) return denied;

  const url = new URL(`${TOOLBOX_BASE_URL}${path}`);
  request.nextUrl.searchParams.forEach((value, key) => url.searchParams.append(key, value));

  return proxyFetch(url.toString(), {
    method: "DELETE",
    headers: { Authorization: authHeader(request), Accept: "application/json" },
  });
}
