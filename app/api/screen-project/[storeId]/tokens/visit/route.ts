import { NextRequest } from "next/server";
import { forwardTokenPost } from "../_lib/forward-token";

/**
 * POST /api/screen-project/[storeId]/tokens/visit?stations[]=…
 * Proxy → POST {SCREEN_PROJECT_BASE_URL}/{storeId}/tokens/visit
 * Tokens for the chosen stations inside the caller's timed visit (drive-thru permission).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string }> },
) {
  const { storeId } = await params;
  return forwardTokenPost(request, storeId, "/visit");
}
