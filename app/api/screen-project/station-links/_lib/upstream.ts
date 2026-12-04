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

const UPSTREAM_TIMEOUT_MS = 15_000;
const NO_CONTENT = 204;
const BAD_REQUEST = 400;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;

// A station id is digits only: "42" passes, "42/reset-device" and "../x" do not.
// https://regex101.com/?regex=%5E%5Cd%7B1%2C12%7D%24&testString=42
const STATION_ID = /^\d{1,12}$/;

/** A request this proxy refuses before it reaches upstream. */
export function badRequest(message: string): NextResponse {
  return errorResponse("VALIDATION_ERROR", message, BAD_REQUEST);
}

/** The station id from the path, or null when it is not a plain number. */
export function stationIdOf(raw: string): string | null {
  return STATION_ID.test(raw) ? raw : null;
}

/**
 * The one authenticated proxy behind the station-links routes (HQ only upstream):
 * checks the bearer token is there, forwards it to ScreensPizza and returns the
 * upstream status and body as they are (a 403 tells the page the person is not HQ).
 *
 * @param path  upstream path under `/station-links`, e.g. "" or "/42/reset-device"
 * @param query forwarded query string (GET only)
 */
export async function forwardStationLinks(
  request: NextRequest,
  method: "GET" | "POST",
  path: string,
  query?: URLSearchParams,
): Promise<NextResponse> {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const authorization = getAuthorizationHeader(request)!;
  const upstreamUrl = new URL(`${SCREEN_PROJECT_BASE_URL}/station-links${path}`);
  query?.forEach((value, key) => upstreamUrl.searchParams.append(key, value));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(upstreamUrl.toString(), {
      method,
      headers: { Authorization: authorization, Accept: "application/json" },
      signal: controller.signal,
    });

    // 204 No Content — return empty body
    if (upstream.status === NO_CONTENT) {
      return new NextResponse(null, { status: NO_CONTENT });
    }

    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
        // The create answer carries the link's secret key: never cached anywhere.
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
