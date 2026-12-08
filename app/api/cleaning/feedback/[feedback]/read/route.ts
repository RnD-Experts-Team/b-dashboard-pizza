import { NextRequest } from "next/server";
import {
  CLEANING_BASE_URL,
  errorResponse,
  forwardJson,
  getHeaders,
  requireAuthorization,
} from "../../../_lib/route-utils";

export const dynamic = "force-dynamic";

const ID_RE = /^\d+$/;

/**
 * POST /api/cleaning/feedback/{feedback}/read → 200
 *
 * Idempotent upstream: reading twice keeps the FIRST `read_at` (the first time
 * is what answers "how long did this sit unread"), so retrying is harmless.
 *
 * The URL carries no store, so the client's `X-Store-Id` hint is forwarded (by
 * `getHeaders`) for the backend's store-scoped rule to resolve a store manager.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ feedback: string }> }
) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const { feedback } = await params;
  if (!ID_RE.test(feedback)) {
    return errorResponse("INVALID_PARAM", "Feedback id must be numeric.", 400);
  }

  return forwardJson(`${CLEANING_BASE_URL}/feedback/${encodeURIComponent(feedback)}/read`, {
    method: "POST",
    headers: getHeaders(request),
  });
}
