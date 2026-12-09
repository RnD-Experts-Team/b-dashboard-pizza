import { NextRequest, NextResponse } from "next/server";
import { requireAuthorization, getAuthorizationHeader, errorResponse } from "@/app/api/_lib/auth";

const SCREEN_PROJECT_BASE_URL =
  process.env.SCREEN_PROJECT_BASE_URL ||
  process.env.NEXT_PUBLIC_SCREEN_PROJECT_BASE_URL ||
  "https://control.screens.lcportal.cloud/api";

const UPSTREAM_TIMEOUT_MS = 30_000;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;

/**
 * GET /api/screen-project/kiosk/stations?stores[]=…
 * Proxy → GET {SCREEN_PROJECT_BASE_URL}/kiosk/stations?stores[]=…
 * Every station of those stores with its station kit's state (version, last heartbeat, last
 * facts, updater). HQ only: upstream answers 403 to anyone else, which hides the section.
 */
export async function GET(request: NextRequest) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const upstreamUrl = new URL(`${SCREEN_PROJECT_BASE_URL}/kiosk/stations`);
  request.nextUrl.searchParams.getAll("stores[]").forEach((store) => upstreamUrl.searchParams.append("stores[]", store));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(upstreamUrl.toString(), {
      headers: { Authorization: getAuthorizationHeader(request)!, Accept: "application/json" },
      signal: controller.signal,
    });
    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return errorResponse("TIMEOUT", "Upstream request timed out", GATEWAY_TIMEOUT);
    }
    return errorResponse("UPSTREAM_ERROR", "Failed to reach screen project service", BAD_GATEWAY);
  } finally {
    clearTimeout(timer);
  }
}
