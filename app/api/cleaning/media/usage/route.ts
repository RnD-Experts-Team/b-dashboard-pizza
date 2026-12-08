import { NextRequest } from "next/server";
import {
  CLEANING_BASE_URL,
  forwardJson,
  getHeaders,
  requireAuthorization,
} from "../../_lib/route-utils";

export const dynamic = "force-dynamic";

/**
 * GET /api/cleaning/media/usage — how much space proof photos/videos use, how
 * much compression saved, and what the next nightly sweep will archive.
 *
 * Read-only. Deletion itself is a scheduled server command
 * (`cleaning:archive-media`), not an endpoint — there is nothing to call.
 */
export async function GET(request: NextRequest) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  return forwardJson(`${CLEANING_BASE_URL}/media/usage`, {
    method: "GET",
    headers: getHeaders(request),
  });
}
