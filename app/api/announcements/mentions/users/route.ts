import { NextRequest } from "next/server";
import { proxyNotifications } from "../../_lib/proxy";
import { invalidMentionQuery } from "../../_lib/validate";

/**
 * GET /api/announcements/mentions/users?q=ah&limit=10
 * Proxy → GET {NOTIFICATIONS_BASE_URL}/announcements/mentions/users
 * The @ picker search: whoever it returns can be mentioned. Polling-friendly tier.
 */
export async function GET(request: NextRequest) {
  const invalid = invalidMentionQuery(request);
  if (invalid) return invalid;
  return proxyNotifications(request, "/announcements/mentions/users", {
    method: "GET",
    query: ["q", "limit"],
  });
}
