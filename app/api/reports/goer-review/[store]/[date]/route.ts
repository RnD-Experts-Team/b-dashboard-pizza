import { NextRequest } from "next/server";
import { requireAuthorization, errorResponse } from "@/app/api/_lib/auth";
import { proxyBusinessReport } from "@/app/api/reports/_lib/business-proxy";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const DATA_BASE_URL =
  process.env.DATA_API_URL ||
  process.env.NEXT_PUBLIC_DATA_API_URL ||
  "https://data.lcportal.cloud/api";

const HTTP_BAD_REQUEST = 400;
const STORE_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET /api/reports/goer-review/{store}/{date}
 * Proxy → GET {DATA_API_URL}/reports/goer-review/{store}/{date}
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ store: string; date: string }> },
) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const { store, date } = await params;
  if (!STORE_RE.test(store) || !DATE_RE.test(date)) {
    return errorResponse("INVALID_REQUEST", "A store number and a YYYY-MM-DD date are required", HTTP_BAD_REQUEST);
  }

  return proxyBusinessReport(request, `${DATA_BASE_URL}/reports/goer-review/${store}/${date}`, "data service", {
    method: "GET",
  });
}
