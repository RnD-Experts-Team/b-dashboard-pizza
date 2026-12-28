import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthorization,
  getAuthorizationHeader,
  errorResponse,
} from "@/app/api/_lib/auth";

const HIRING_BASE_URL =
  process.env.HIRING_API_URL ||
  process.env.NEXT_PUBLIC_HIRING_API_URL ||
  "https://hiring.lcportal.cloud/api";

const LIST_TIMEOUT_MS = Number(process.env.HIRING_TIMEOUT_MS) || 30_000;
const FILE_TIMEOUT_MS = Number(process.env.HIRING_EXPORT_TIMEOUT_MS) || 5 * 60_000;

/**
 * Proxy → GET {HIRING_BASE_URL}/v1/stores/{storeId}/paystubs{path}. Files (the
 * PDF and the zip) are streamed through and may take longer than the list.
 */
export async function proxyPaystubs(
  request: NextRequest,
  storeId: string,
  path = "",
): Promise<NextResponse> {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), path ? FILE_TIMEOUT_MS : LIST_TIMEOUT_MS);

  try {
    const upstream = await fetch(
      `${HIRING_BASE_URL}/v1/stores/${encodeURIComponent(storeId)}/paystubs${path}${request.nextUrl.search}`,
      {
        headers: {
          Authorization: getAuthorizationHeader(request)!,
          Accept: "application/json",
        },
        signal: controller.signal,
      },
    );

    const headers = new Headers({
      "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      "Cache-Control": "no-store",
    });
    const disposition = upstream.headers.get("Content-Disposition");
    if (disposition) headers.set("Content-Disposition", disposition);

    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return errorResponse("TIMEOUT", "Upstream request timed out", 504);
    }
    return errorResponse("UPSTREAM_ERROR", "Failed to reach hiring service", 502);
  } finally {
    clearTimeout(timer);
  }
}
