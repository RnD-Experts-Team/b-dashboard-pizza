import { NextRequest } from "next/server";
import {
  CLEANING_BASE_URL,
  errorResponse,
  forwardJson,
  jsonHeaders,
  requireAuthorization,
} from "../../../../../_lib/route-utils";

export const dynamic = "force-dynamic";

const ID_RE = /^\d+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The four reasons the upstream accepts — anything else is a 422 here, not a round trip. */
const REASON_CODES = new Set(["store_closed", "equipment_down", "not_applicable", "other"]);
/** Upstream limit on the free-text note. */
const MAX_NOTE_LENGTH = 2000;

/**
 * POST /api/cleaning/stores/{storeId}/tasks/{task}/not-done
 * `{ date?, reason_code, reason_note? }` — "Can't Do": the manager declares a
 * still-open task will not be done. `reason_note` is required for `other`.
 *
 * Removed again with the existing `/uncomplete` route.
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

  let raw: Record<string, unknown>;
  try {
    raw = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorResponse("INVALID_PARAM", "Invalid JSON in request body.", 400);
  }

  const reasonCode = typeof raw.reason_code === "string" ? raw.reason_code : "";
  if (!REASON_CODES.has(reasonCode)) {
    return errorResponse("VALIDATION_ERROR", "Pick one of the reasons.", 422, {
      upstream: { errors: { reason_code: ["Pick one of the reasons."] } },
    });
  }
  const note = typeof raw.reason_note === "string" ? raw.reason_note.trim() : "";
  if (reasonCode === "other" && !note) {
    return errorResponse("VALIDATION_ERROR", "Write a short note for “Other”.", 422, {
      upstream: { errors: { reason_note: ["Write a short note for “Other”."] } },
    });
  }
  if (note.length > MAX_NOTE_LENGTH) {
    return errorResponse(
      "VALIDATION_ERROR",
      `The note must not be longer than ${MAX_NOTE_LENGTH} characters.`,
      422,
      {
        upstream: {
          errors: { reason_note: [`The note must not be longer than ${MAX_NOTE_LENGTH} characters.`] },
        },
      }
    );
  }

  // Forward only what the upstream defines; `date` defaults to today there.
  const payload: Record<string, unknown> = { reason_code: reasonCode };
  if (typeof raw.date === "string" && DATE_RE.test(raw.date)) payload.date = raw.date;
  if (note) payload.reason_note = note;

  return forwardJson(
    `${CLEANING_BASE_URL}/stores/${encodeURIComponent(storeId)}/tasks/${encodeURIComponent(
      task
    )}/not-done`,
    { method: "POST", headers: jsonHeaders(request), body: JSON.stringify(payload) }
  );
}
