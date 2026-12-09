import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthorization,
  getAuthorizationHeader,
  errorResponse,
} from "@/app/api/_lib/auth";

const SCREEN_PROJECT_BASE_URL =
  process.env.SCREEN_PROJECT_BASE_URL ||
  process.env.NEXT_PUBLIC_SCREEN_PROJECT_BASE_URL ||
  "https://control.screens.lcportal.cloud/api";

const DEFAULT_TIMEOUT_MS = 15_000;
const NO_CONTENT = 204;
const BAD_REQUEST = 400;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;

// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%24
const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHUNK_INDEX = /^\d{1,6}$/;

export function badRequest(message: string): NextResponse {
  return errorResponse("VALIDATION_ERROR", message, BAD_REQUEST);
}

/** The upload id and chunk index from the path, or null when either is malformed. */
export function uploadPathOf(upload: string, chunkIndex?: string): string | null {
  if (!UPLOAD_ID.test(upload)) return null;
  if (chunkIndex === undefined) return upload;
  return CHUNK_INDEX.test(chunkIndex) ? `${upload}/chunks/${chunkIndex}` : null;
}

interface ForwardOptions {
  query?: URLSearchParams;
  /** "json": the request's JSON body; "raw": its bytes and Content-Type as they came (a chunk). */
  body?: "json" | "raw";
  timeoutMs?: number;
}

/**
 * The one authenticated proxy behind the all-stores media library routes. ScreensPizza
 * (with pizzasys) decides who may do what, at which stores: its status and body come back
 * as they are, so a 403 tells the page a store was refused.
 *
 * @param path upstream path under `/media-library`, e.g. "" or "/uploads"
 */
export async function forwardMediaLibrary(
  request: NextRequest,
  method: "GET" | "POST" | "DELETE",
  path: string,
  { query, body, timeoutMs = DEFAULT_TIMEOUT_MS }: ForwardOptions = {},
): Promise<NextResponse> {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const upstreamUrl = new URL(`${SCREEN_PROJECT_BASE_URL}/media-library${path}`);
  query?.forEach((value, key) => upstreamUrl.searchParams.append(key, value));

  const headers: Record<string, string> = {
    Authorization: getAuthorizationHeader(request)!,
    Accept: "application/json",
  };
  let payload: BodyInit | undefined;
  try {
    if (body === "json") {
      payload = JSON.stringify(await request.json());
      headers["Content-Type"] = "application/json";
    } else if (body === "raw") {
      const contentType = request.headers.get("Content-Type") ?? "";
      if (!contentType.startsWith("multipart/form-data")) {
        return badRequest("Expected multipart/form-data body");
      }
      payload = await request.arrayBuffer();
      headers["Content-Type"] = contentType;
    }
  } catch {
    return badRequest("Could not read the request body");
  }

  try {
    const upstream = await fetch(upstreamUrl.toString(), {
      method,
      headers,
      body: payload,
      // Stop when the browser gives up (it retries chunks itself).
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]),
    });

    if (upstream.status === NO_CONTENT) {
      return new NextResponse(null, { status: NO_CONTENT });
    }

    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError")) {
      return errorResponse("TIMEOUT", "Upstream request timed out", GATEWAY_TIMEOUT);
    }
    return errorResponse("UPSTREAM_ERROR", "Failed to reach screen project service", BAD_GATEWAY);
  }
}
