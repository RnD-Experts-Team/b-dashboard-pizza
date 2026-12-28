import { NextRequest } from "next/server";
import { invalidParam, isPositiveIntParam, proxyNotifications } from "../../_lib/proxy";
import { invalidPagingQuery } from "../../_lib/validate";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/announcements/:id/recipients?page=&per_page=
 * Proxy → GET {NOTIFICATIONS_BASE_URL}/announcements/:id/recipients
 * The people a "specific people" post is for, A–Z, the author included
 * (`data: [{ id, name }]`). The announcement itself does not carry them, so the
 * composer reads this when it edits such a post.
 */
export async function GET(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isPositiveIntParam(id)) return invalidParam("announcement id");
  const bad = invalidPagingQuery(request);
  if (bad) return bad;
  return proxyNotifications(request, `/announcements/${id}/recipients`, {
    method: "GET",
    query: ["page", "per_page"],
  });
}
