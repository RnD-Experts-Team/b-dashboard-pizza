import { NextRequest } from "next/server";
import {
  CLEANING_BASE_URL,
  errorResponse,
  forwardUpload,
  requireAuthorization,
} from "../../../../../_lib/route-utils";

export const dynamic = "force-dynamic";

const ID_RE = /^\d+$/;

/**
 * POST /api/cleaning/stores/{storeId}/tasks/{task}/complete
 * multipart/form-data: date, employee_ids[], note?, photos[]? (images AND/OR
 * videos — the field name did not change when video support was added).
 *
 * The body is STREAMED to the upstream rather than parsed and rebuilt: proof
 * can now be a video of up to ~200 MB, which must not sit in this server's
 * memory. The upstream stays the validator (employee_ids, file type, size and
 * video length all come back as 422s with a message written for the user).
 *
 * The browser's own `Content-Type` is forwarded as is, so the multipart
 * boundary stays valid — never set one here.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; task: string }> }
) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const { storeId, task } = await params;
  if (!ID_RE.test(storeId) || !ID_RE.test(task)) {
    return errorResponse("INVALID_PARAM", "Store id and task id must be numeric.", 400);
  }

  return forwardUpload(
    `${CLEANING_BASE_URL}/stores/${encodeURIComponent(storeId)}/tasks/${encodeURIComponent(
      task
    )}/complete`,
    request
  );
}
