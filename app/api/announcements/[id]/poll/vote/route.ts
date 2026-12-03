import { NextRequest } from "next/server";
import { invalidParam, isPositiveIntParam, proxyNotifications } from "../../../_lib/proxy";
import { validateVoteBody } from "../../../_lib/validate";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PUT /api/announcements/:id/poll/vote  { option_ids: [3] }
 * Proxy → PUT {NOTIFICATIONS_BASE_URL}/announcements/:id/poll/vote
 * The user's WHOLE vote (sending other ids replaces it). Answers the updated poll.
 */
export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isPositiveIntParam(id)) return invalidParam("announcement id");
  return proxyNotifications(request, `/announcements/${id}/poll/vote`, {
    method: "PUT",
    body: "json",
    validateJson: validateVoteBody,
  });
}

/**
 * DELETE /api/announcements/:id/poll/vote
 * Removes the user's vote. Answers the updated poll (`my_option_ids: []`).
 */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!isPositiveIntParam(id)) return invalidParam("announcement id");
  return proxyNotifications(request, `/announcements/${id}/poll/vote`, { method: "DELETE" });
}
