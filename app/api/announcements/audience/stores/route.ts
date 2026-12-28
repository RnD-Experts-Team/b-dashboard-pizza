import { NextRequest } from "next/server";
import { proxyNotifications } from "../../_lib/proxy";
import { invalidAudienceStoresQuery } from "../../_lib/validate";

/**
 * GET /api/announcements/audience/stores?role[]=Store Manager&role[]=Shift Lead
 * Proxy → GET {NOTIFICATIONS_BASE_URL}/announcements/audience/stores
 * The stores where people hold those roles, with how many: `data: [{ id, users_count }]`
 * (`id` is the pizzasys store code). No `role[]` = the stores of every role. The key is
 * forwarded exactly as `role[]`, repeated. Admin only (403 otherwise).
 */
export async function GET(request: NextRequest) {
  const invalid = invalidAudienceStoresQuery(request);
  if (invalid) return invalid;
  return proxyNotifications(request, "/announcements/audience/stores", {
    method: "GET",
    query: ["role[]"],
  });
}
