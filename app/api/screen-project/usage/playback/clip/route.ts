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

const UPSTREAM_TIMEOUT_MS = 30_000;
/** What a clip may be served as; anything else upstream is passed as a plain download. */
const AUDIO_TYPES = new Set(["audio/webm", "audio/ogg", "audio/mp4"]);

/**
 * GET /api/screen-project/usage/playback/clip?id=…&stores[]=…
 * Proxy → GET {SCREEN_PROJECT_BASE_URL}/usage/playback/clip
 * The audio clip of one suspected-playback flag (bytes, not JSON).
 */
export async function GET(request: NextRequest) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const upstreamUrl = new URL(`${SCREEN_PROJECT_BASE_URL}/usage/playback/clip`);
  for (const key of ["id", "stores[]"]) {
    for (const value of request.nextUrl.searchParams.getAll(key)) upstreamUrl.searchParams.append(key, value);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(upstreamUrl.toString(), {
      headers: { Authorization: getAuthorizationHeader(request)!, Accept: "audio/*, application/json" },
      signal: controller.signal,
    });
    const type = (upstream.headers.get("Content-Type") || "").split(";")[0].trim();
    if (!upstream.ok) {
      return new NextResponse(await upstream.text(), {
        status: upstream.status,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }
    return new NextResponse(await upstream.arrayBuffer(), {
      status: 200,
      headers: {
        "Content-Type": AUDIO_TYPES.has(type) ? type : "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return errorResponse("TIMEOUT", "Upstream request timed out", 504);
    }
    return errorResponse("UPSTREAM_ERROR", "Failed to reach screen project service", 502);
  } finally {
    clearTimeout(timer);
  }
}
