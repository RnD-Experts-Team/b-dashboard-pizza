import { NextRequest } from "next/server";
import {
  COMMENT_UPSTREAM,
  invalidParam,
  isPositiveIntParam,
  proxyNotifications,
} from "../../../../_lib/proxy";
import { invalidPagingQuery } from "../../../../_lib/validate";

/**
 * GET /api/announcements/:id/comments/:commentId/replies?page=&per_page=
 * Proxy → GET {NOTIFICATIONS_BASE_URL}{COMMENT_UPSTREAM(commentId)}/replies
 * One comment's replies, paginated, oldest first, in the comment shape.
 *
 * The announcement id is validated but not used upstream: the backend
 * addresses a comment by its own id (see COMMENT_UPSTREAM).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  const { id, commentId } = await params;
  if (!isPositiveIntParam(id)) return invalidParam("announcement id");
  if (!isPositiveIntParam(commentId)) return invalidParam("comment id");
  const bad = invalidPagingQuery(request);
  if (bad) return bad;
  return proxyNotifications(request, `${COMMENT_UPSTREAM(commentId)}/replies`, {
    method: "GET",
    query: ["page", "per_page"],
  });
}
