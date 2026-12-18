import { NextRequest, NextResponse } from "next/server";
import { errorResponse, requireAuthorization } from "@/app/api/_lib/auth";
import { TOOLBOX_BASE_URL, TOOLBOX_UPLOAD_TIMEOUT_MS } from "./toolbox-proxy";

/**
 * What the Courses BFF routes need beyond `toolbox-proxy.ts` (which stays as it
 * is): UUID / chunk-index validation, a size-capped chunk POST, and a binary GET
 * for the xlsx export. Everything else (JSON GET / POST / DELETE, multipart
 * create/update) uses the existing `toolboxGet` / `toolboxPost` / `toolboxPostRaw`
 * / `toolboxDelete`.
 *
 * Same contract as there: the upstream status and body go back VERBATIM, because
 * the client branches on the API's own `error.code`.
 */

/** The server makes the upload uuid (Laravel `Str::uuid`). Never trusted raw. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 0 … 999999 (the API allows at most 100 000 chunks). */
const CHUNK_INDEX_RE = /^(?:0|[1-9]\d{0,5})$/;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function isChunkIndex(value: string): boolean {
  return CHUNK_INDEX_RE.test(value);
}

/** A 400 for a bad upload id or chunk index, or null when both are fine. */
export function checkUpload(uploadUuid: string, chunkIndex?: string): NextResponse | null {
  if (!isUuid(uploadUuid)) return errorResponse("INVALID_REQUEST", "Invalid upload id.", 400);
  if (chunkIndex !== undefined && !isChunkIndex(chunkIndex)) {
    return errorResponse("INVALID_REQUEST", "Invalid chunk index.", 400);
  }
  return null;
}

/**
 * The most body bytes a chunk route reads before it answers 413. The chunk is
 * buffered here before the upstream checks the token, so without a cap anyone
 * could stream gigabytes at it. The server's chunks are ~1 MB (and only ever
 * get smaller: the client halves on 413).
 */
export const CHUNK_MAX_BYTES = 8 * 1024 * 1024;

/** The body, or null when it is over `maxBytes` (declared length first, then counted). */
async function readBodyLimited(
  request: NextRequest,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;

  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);

  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }

  const all = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    all.set(part, offset);
    offset += part.byteLength;
  }
  return all;
}

function isNullBodyStatus(status: number): boolean {
  return status === 204 || status === 205 || status === 304;
}

function upstreamFailure(err: unknown, url: string, method: string): NextResponse {
  const name = (err as { name?: string } | null)?.name;
  if (name === "TimeoutError" || name === "AbortError") {
    return errorResponse("TIMEOUT", "The toolbox service took too long to answer.", 504);
  }
  // Server-side only: the cause (ENOTFOUND, ECONNREFUSED, TLS) is what you need to
  // fix a wrong TOOLBOX_API_URL, and it never reaches the client.
  const cause = (err as { cause?: { code?: string; message?: string } } | null)?.cause;
  console.error(
    `[courses-proxy] ${method} ${url} failed:`,
    cause?.code ?? cause?.message ?? (err instanceof Error ? err.message : err),
  );
  return errorResponse("UPSTREAM_ERROR", "Could not reach the toolbox service.", 502);
}

/**
 * POST one video chunk. The multipart bytes and boundary go through verbatim (no
 * re-parsing of the form), capped at `CHUNK_MAX_BYTES`. The long upload timeout
 * covers the LAST chunk, whose answer only comes after the server has joined the
 * file and checked it is a real MP4.
 */
export async function toolboxPostChunk(
  request: NextRequest,
  path: string,
): Promise<NextResponse> {
  const denied = requireAuthorization(request);
  if (denied) return denied;

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return errorResponse("INVALID_REQUEST", "Expected a multipart/form-data body.", 400);
  }

  let raw: Uint8Array | null;
  try {
    raw = await readBodyLimited(request, CHUNK_MAX_BYTES);
  } catch {
    return errorResponse("INVALID_REQUEST", "Could not read the request body.", 400);
  }
  // 413 is the signal the client reacts to: it halves the chunk size.
  if (raw === null) return errorResponse("INVALID_REQUEST", "The request is too large.", 413);

  const body = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
  const url = `${TOOLBOX_BASE_URL}${path}`;

  try {
    const upstream = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: request.headers.get("authorization") ?? "",
        Accept: "application/json",
        "Content-Type": contentType,
      },
      body,
      cache: "no-store",
      // Stop when the browser gives up (Cancel, a retry) or the time is up.
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(TOOLBOX_UPLOAD_TIMEOUT_MS)]),
    });

    const text = isNullBodyStatus(upstream.status) ? null : await upstream.text();
    const headers: Record<string, string> = {
      "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      "Cache-Control": "no-store",
    };
    const retryAfter = upstream.headers.get("Retry-After");
    if (retryAfter) headers["Retry-After"] = retryAfter;
    return new NextResponse(text, { status: upstream.status, headers });
  } catch (err) {
    return upstreamFailure(err, url, "POST");
  }
}

/**
 * GET a binary file (the xlsx export): the bytes are streamed through untouched
 * with `Content-Type`, `Content-Disposition` and `Content-Length`. The query is
 * forwarded as-is (the export takes the report's own filters). An upstream error
 * is JSON and goes back verbatim.
 */
export async function toolboxGetBinary(
  request: NextRequest,
  path: string,
): Promise<NextResponse> {
  const denied = requireAuthorization(request);
  if (denied) return denied;

  const target = new URL(`${TOOLBOX_BASE_URL}${path}`);
  request.nextUrl.searchParams.forEach((value, key) => target.searchParams.append(key, value));
  const url = target.toString();

  try {
    const upstream = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: request.headers.get("authorization") ?? "",
        Accept: "*/*",
      },
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(TOOLBOX_UPLOAD_TIMEOUT_MS)]),
    });

    const contentType = upstream.headers.get("Content-Type") || "application/octet-stream";

    // An error (JSON) is small: read it as text and pass it back verbatim.
    if (!upstream.ok || /json/i.test(contentType)) {
      const text = isNullBodyStatus(upstream.status) ? null : await upstream.text();
      const errorHeaders: Record<string, string> = {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
      };
      const retryAfter = upstream.headers.get("Retry-After");
      if (retryAfter) errorHeaders["Retry-After"] = retryAfter;
      return new NextResponse(text, { status: upstream.status, headers: errorHeaders });
    }

    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
    };
    const disposition = upstream.headers.get("Content-Disposition");
    if (disposition) headers["Content-Disposition"] = disposition;
    // A compressed body's Content-Length is the compressed size: let the runtime decide.
    const length = upstream.headers.get("Content-Length");
    if (length && !upstream.headers.get("Content-Encoding")) headers["Content-Length"] = length;

    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch (err) {
    return upstreamFailure(err, url, "GET");
  }
}
