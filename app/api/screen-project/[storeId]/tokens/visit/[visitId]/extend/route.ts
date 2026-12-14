import { NextRequest } from "next/server";
import { badRequest, forwardTokenPost, numericIdOf } from "../../../_lib/forward-token";

/**
 * POST /api/screen-project/[storeId]/tokens/visit/[visitId]/extend
 * Proxy → POST {SCREEN_PROJECT_BASE_URL}/{storeId}/tokens/visit/{visitId}/extend
 * Adds the extension to the visit's deadline (only in its last minute, upstream decides).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; visitId: string }> },
) {
  const { storeId, visitId: raw } = await params;
  const visitId = numericIdOf(raw);
  if (!visitId) return badRequest("visitId must be a number");

  return forwardTokenPost(request, storeId, `/visit/${visitId}/extend`);
}
