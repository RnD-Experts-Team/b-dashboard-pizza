import { NextRequest } from "next/server";
import {
  CLEANING_BASE_URL,
  errorResponse,
  forwardJson,
  getHeaders,
  jsonHeaders,
  requireAuthorization,
} from "../../../_lib/route-utils";

export const dynamic = "force-dynamic";

const ID_RE = /^\d+$/;

/** Query params the upstream understands — anything else is dropped, not forwarded. */
const LIST_PARAMS = ["unread", "cleaning_task_id", "limit"] as const;

/** Upstream limit on a message body. */
const MAX_BODY_LENGTH = 5000;

/**
 * GET /api/cleaning/stores/{storeId}/feedback?unread=1&cleaning_task_id=&limit=
 *
 * `{ store_id, unread_count, data: [...] }` — FLAT (`data` is the array itself).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string }> }
) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const { storeId } = await params;
  if (!ID_RE.test(storeId)) {
    return errorResponse("INVALID_PARAM", "Store id must be numeric.", 400);
  }

  const query = new URLSearchParams();
  for (const name of LIST_PARAMS) {
    const value = request.nextUrl.searchParams.get(name);
    if (value && ID_RE.test(value)) query.set(name, value);
  }
  const qs = query.toString();

  return forwardJson(
    `${CLEANING_BASE_URL}/stores/${encodeURIComponent(storeId)}/feedback${qs ? `?${qs}` : ""}`,
    { method: "GET", headers: getHeaders(request) }
  );
}

/**
 * POST /api/cleaning/stores/{storeId}/feedback → 201
 * `{ body, cleaning_task_id?, evaluation_id? }`
 *
 * The upstream also queues an in-app notification to the store's manager(s), so
 * this is NOT retried: a retry after a 5xx that arrived once the message was
 * saved would notify them twice.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string }> }
) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const { storeId } = await params;
  if (!ID_RE.test(storeId)) {
    return errorResponse("INVALID_PARAM", "Store id must be numeric.", 400);
  }

  let raw: Record<string, unknown>;
  try {
    raw = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorResponse("INVALID_PARAM", "Invalid JSON in request body.", 400);
  }

  const body = typeof raw.body === "string" ? raw.body.trim() : "";
  if (!body) {
    return errorResponse("VALIDATION_ERROR", "The message is required.", 422, {
      field: "body",
    });
  }
  if (body.length > MAX_BODY_LENGTH) {
    return errorResponse(
      "VALIDATION_ERROR",
      `The message must not be longer than ${MAX_BODY_LENGTH} characters.`,
      422,
      { field: "body" }
    );
  }

  // Forward only the fields the upstream defines.
  const payload: Record<string, unknown> = { body };
  if (typeof raw.cleaning_task_id === "number") payload.cleaning_task_id = raw.cleaning_task_id;
  if (typeof raw.evaluation_id === "number") payload.evaluation_id = raw.evaluation_id;

  return forwardJson(
    `${CLEANING_BASE_URL}/stores/${encodeURIComponent(storeId)}/feedback`,
    { method: "POST", headers: jsonHeaders(request), body: JSON.stringify(payload) },
    { retries: 0 }
  );
}
