import { NextRequest } from "next/server";
import { forwardTokenPost } from "../_lib/forward-token";

/**
 * POST /api/screen-project/[storeId]/tokens/drive-thru
 * Proxy → POST {SCREEN_PROJECT_BASE_URL}/{storeId}/tokens/drive-thru
 * The store's Drive Thru token — holders of the drive-thru permission only.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string }> },
) {
  const { storeId } = await params;
  return forwardTokenPost(request, storeId, "/drive-thru");
}
