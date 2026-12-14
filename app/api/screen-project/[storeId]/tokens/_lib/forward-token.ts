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
const BAD_REQUEST = 400;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;

// A visit id is digits only: "42" passes, "42/extend" and "../x" do not.
// https://regex101.com/?regex=%5E%5Cd%7B1%2C12%7D%24&testString=42
const NUMERIC_ID = /^\d{1,12}$/;

/** The id from the path, or null when it is not a plain number. */
export function numericIdOf(raw: string): string | null {
  return NUMERIC_ID.test(raw) ? raw : null;
}

export function badRequest(message: string): NextResponse {
  return errorResponse("VALIDATION_ERROR", message, BAD_REQUEST);
}

/**
 * POSTs to ScreensPizza `/{storeId}/tokens{path}` with the caller's bearer token and the
 * `stations[]` query, and returns the upstream status and body as they are — the page reads
 * ScreensPizza's own `error` codes (`visit_required`, `too_early`, `ended`, `no_drive_thru`).
 */
export async function forwardTokenPost(
  request: NextRequest,
  storeId: string,
  path: string,
): Promise<NextResponse> {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const authorization = getAuthorizationHeader(request)!;
  const upstreamUrl = new URL(`${SCREEN_PROJECT_BASE_URL}/${encodeURIComponent(storeId)}/tokens${path}`);
  request.nextUrl.searchParams.getAll("stations[]").forEach((id) => upstreamUrl.searchParams.append("stations[]", id));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(upstreamUrl.toString(), {
      method: "POST",
      headers: { Authorization: authorization, Accept: "application/json", "Content-Type": "application/json" },
      signal: controller.signal,
    });

    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
        // LiveKit tokens: never cached anywhere.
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
