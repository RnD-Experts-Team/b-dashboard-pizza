import { NextRequest } from "next/server";
import { forwardMediaLibrary } from "../_lib/upstream";

/**
 * POST /api/screen-project/media-library/uploads   { stores[], total_chunks }
 * Proxy → POST {SCREEN_PROJECT_BASE_URL}/media-library/uploads
 */
export async function POST(request: NextRequest) {
  return forwardMediaLibrary(request, "POST", "/uploads", { body: "json" });
}
