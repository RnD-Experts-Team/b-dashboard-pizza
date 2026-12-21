import { NextRequest } from "next/server";
import {
  ADMIN_COMMENT_UPSTREAM,
  invalidParam,
  isPositiveIntParam,
  proxyNotifications,
} from "../../../_lib/proxy";

/**
 * DELETE /api/announcements/admin/comments/:commentId
 * Proxy → DELETE {NOTIFICATIONS_BASE_URL}/announcements/admin/comments/:commentId
 * Deletes anyone's comment, with its replies. Who may call it is a pizzasys rule
 * (super admin); everyone else gets the backend's 403.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ commentId: string }> },
) {
  const { commentId } = await params;
  if (!isPositiveIntParam(commentId)) return invalidParam("comment id");
  return proxyNotifications(request, ADMIN_COMMENT_UPSTREAM(commentId), { method: "DELETE" });
}
