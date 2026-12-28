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

/**
 * POST /api/screen-project/[storeId]/usage/playback
 * Proxy → POST {SCREEN_PROJECT_BASE_URL}/{storeId}/usage/playback (multipart)
 * The manager's browser reporting a suspected-playback flag, with a short clip of its mic.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string }> },
) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const authorization = getAuthorizationHeader(request)!;
  const { storeId } = await params;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    // Re-sent as a new multipart body: fetch sets the boundary itself.
    const form = await request.formData();
    const upstream = await fetch(`${SCREEN_PROJECT_BASE_URL}/${encodeURIComponent(storeId)}/usage/playback`, {
      method: "POST",
      body: form,
      headers: { Authorization: authorization, Accept: "application/json" },
      signal: controller.signal,
    });

    const body = upstream.status === 204 ? null : await upstream.text();

    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
        "Cache-Control": "no-store",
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
