import { NextRequest, NextResponse } from "next/server";
import {
  errorResponse,
  getAuthorizationHeader,
  requireAuthorization,
} from "@/app/api/_lib/auth";
import {
  NOTIFICATIONS_BASE_URL,
  UPLOAD_TIMEOUT_MS,
  invalidParam,
  isPositiveIntParam,
  proxyNotifications,
} from "../../_lib/proxy";
import { invalidReportQuery } from "../../_lib/validate";

const QUERY = ["from", "to", "store_id", "per_page", "list", "page", "option_id"] as const;
const PASS_THROUGH_HEADERS = ["Content-Type", "Content-Disposition", "Content-Length"] as const;

/**
 * GET /api/announcements/reports/:id
 *   - no `list`: the whole report (summary + every list, page 1);
 *   - `list=viewers&page=2`: that one list, that page;
 *   - `format=csv&list=viewers`: that list as a CSV file, every row.
 * Proxy → GET {NOTIFICATIONS_BASE_URL}/announcements/reports/:id. Admin only.
 *
 * The JSON answers go through `proxyNotifications`. The CSV can't: that proxy
 * refuses anything that isn't JSON, so the file is streamed here instead,
 * keeping the server's file name; a failure still comes back as JSON.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isPositiveIntParam(id)) return invalidParam("announcement id");
  const invalid = invalidReportQuery(request);
  if (invalid) return invalid;

  const upstreamPath = `/announcements/reports/${id}`;
  if (request.nextUrl.searchParams.get("format") !== "csv") {
    return proxyNotifications(request, upstreamPath, { method: "GET", query: QUERY });
  }

  const unauthorized = requireAuthorization(request);
  if (unauthorized) return unauthorized;

  const url = new URL(`${NOTIFICATIONS_BASE_URL}${upstreamPath}`);
  for (const name of [...QUERY, "format"]) {
    const value = request.nextUrl.searchParams.get(name);
    if (value !== null) url.searchParams.set(name, value);
  }

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: getAuthorizationHeader(request) ?? "",
        Accept: "text/csv, application/json;q=0.9, */*;q=0.8",
      },
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(UPLOAD_TIMEOUT_MS)]),
    });
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === "TimeoutError" || name === "AbortError") {
      return errorResponse("TIMEOUT", "The report took too long to download", 504);
    }
    return errorResponse("UPSTREAM_ERROR", "Could not reach the notifications service", 502);
  }

  if (!upstream.ok) {
    const text = await upstream.text().catch(() => "");
    const headers = new Headers({ "Cache-Control": "no-store" });
    const retryAfter = upstream.headers.get("Retry-After");
    if (retryAfter) headers.set("Retry-After", retryAfter);
    try {
      // Laravel's own { message, errors } is what the client reads.
      return NextResponse.json(JSON.parse(text), { status: upstream.status, headers });
    } catch {
      return errorResponse("UPSTREAM_ERROR", "The report could not be downloaded", upstream.status);
    }
  }

  const headers = new Headers({ "Cache-Control": "no-store" });
  const decoded = Boolean(upstream.headers.get("Content-Encoding"));
  for (const name of PASS_THROUGH_HEADERS) {
    // fetch already decoded a compressed body, so its length no longer holds.
    if (decoded && name === "Content-Length") continue;
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has("Content-Type")) headers.set("Content-Type", "text/csv; charset=utf-8");
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
