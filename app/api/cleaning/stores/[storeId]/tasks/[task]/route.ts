import { NextRequest } from "next/server";
import {
  CLEANING_BASE_URL,
  errorResponse,
  forwardJson,
  getHeaders,
  requireAuthorization,
} from "../../../../_lib/route-utils";

export const dynamic = "force-dynamic";

const ID_RE = /^\d+$/;

/**
 * GET /api/cleaning/stores/{storeId}/tasks/{task} — the whole task, for the store
 * that runs it (17 Dec 2026): recurrence rule, start/end, proof setting, link.
 *
 * The store is in the path, so no `X-Store-Id` is needed. The upstream answers
 * 404 — never 403 — for a task that does not run at this store (a 403 would
 * confirm it exists); that status passes through untouched.
 *
 * Read-only on purpose: edits stay on the head-office `PUT /api/cleaning/tasks/{task}`.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; task: string }> }
) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const { storeId, task } = await params;
  if (!ID_RE.test(storeId) || !ID_RE.test(task)) {
    return errorResponse("INVALID_PARAM", "Store id and task id must be numeric.", 400);
  }

  return forwardJson(
    `${CLEANING_BASE_URL}/stores/${encodeURIComponent(storeId)}/tasks/${encodeURIComponent(task)}`,
    { method: "GET", headers: getHeaders(request) }
  );
}
