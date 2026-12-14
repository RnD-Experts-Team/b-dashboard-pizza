import { NextRequest } from "next/server";
import { forwardMediaLibrary } from "../_lib/upstream";

/**
 * DELETE /api/screen-project/media-library/media   { stores[], ids[] }
 * Proxy → DELETE {SCREEN_PROJECT_BASE_URL}/media-library/media
 */
export async function DELETE(request: NextRequest) {
  return forwardMediaLibrary(request, "DELETE", "/media", { body: "json" });
}
