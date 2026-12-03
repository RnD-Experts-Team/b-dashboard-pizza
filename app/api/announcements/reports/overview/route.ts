import { NextRequest } from "next/server";
import { proxyNotifications } from "../../_lib/proxy";
import { invalidReportQuery } from "../../_lib/validate";

/**
 * GET /api/announcements/reports/overview?from=&to=&store_id=
 * Proxy → GET {NOTIFICATIONS_BASE_URL}/announcements/reports/overview
 * Admin only (the auth server's route rules; 403 otherwise).
 */
export async function GET(request: NextRequest) {
  const invalid = invalidReportQuery(request);
  if (invalid) return invalid;
  return proxyNotifications(request, "/announcements/reports/overview", {
    method: "GET",
    query: ["from", "to", "store_id"],
  });
}
