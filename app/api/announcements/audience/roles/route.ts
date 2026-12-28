import { NextRequest } from "next/server";
import { proxyNotifications } from "../../_lib/proxy";

/**
 * GET /api/announcements/audience/roles
 * Proxy → GET {NOTIFICATIONS_BASE_URL}/announcements/audience/roles
 * The roles an announcement can be aimed at ("By role" in the composer), each with
 * how many people hold it right now: `data: [{ name, users_count }]`, A–Z.
 * Admin only: the server answers 403 to anyone who cannot edit announcements.
 */
export async function GET(request: NextRequest) {
  return proxyNotifications(request, "/announcements/audience/roles", { method: "GET" });
}
