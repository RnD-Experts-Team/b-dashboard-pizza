import { NextRequest } from "next/server";
import { forwardMediaLibrary } from "../../_lib/upstream";

/**
 * POST /api/screen-project/media-library/media/primary   { stores[], ids[] }
 * Proxy → POST {SCREEN_PROJECT_BASE_URL}/media-library/media/primary
 */
export async function POST(request: NextRequest) {
  return forwardMediaLibrary(request, "POST", "/media/primary", { body: "json" });
}
