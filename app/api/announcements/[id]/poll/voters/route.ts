import { NextRequest } from "next/server";
import { invalidParam, isPositiveIntParam, proxyNotifications } from "../../../_lib/proxy";
import { invalidVotersQuery } from "../../../_lib/validate";

/**
 * GET /api/announcements/:id/poll/voters?option_id=&page=&per_page=
 * Proxy → GET {NOTIFICATIONS_BASE_URL}/announcements/:id/poll/voters
 * Only when the poll shows voters and the user can see results (403 otherwise).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isPositiveIntParam(id)) return invalidParam("announcement id");
  const invalid = invalidVotersQuery(request);
  if (invalid) return invalid;
  return proxyNotifications(request, `/announcements/${id}/poll/voters`, {
    method: "GET",
    query: ["option_id", "page", "per_page"],
  });
}
