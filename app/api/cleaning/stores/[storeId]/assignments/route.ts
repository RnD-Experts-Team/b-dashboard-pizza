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
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET /api/cleaning/stores/{storeId}/assignments?date=YYYY-MM-DD
 *
 * The planning grid: the store's active employees + what is due that date, each
 * task with its assigned employee ids. `copied_from` set = a SUGGESTION taken
 * from the previous period (nothing stored yet).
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

  const date = request.nextUrl.searchParams.get("date");
  if (date && !DATE_RE.test(date)) {
    return errorResponse("INVALID_PARAM", "date must be YYYY-MM-DD.", 400);
  }

  return forwardJson(
    `${CLEANING_BASE_URL}/stores/${encodeURIComponent(storeId)}/assignments${
      date ? `?date=${date}` : ""
    }`,
    { method: "GET", headers: getHeaders(request) }
  );
}

/**
 * POST /api/cleaning/stores/{storeId}/assignments
 * `{ date, tasks: [{ task_id, employee_ids }] }` — a task in the list is
 * REPLACED by what is sent, one left out is untouched, `[]` clears it. Returns
 * the grid again, in the shape of the GET. (`date` is in the BODY here.)
 *
 * Not retried: a replace is idempotent, but a retry after a slow success would
 * race the manager's next edit and overwrite it.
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

  if (typeof raw.date !== "string" || !DATE_RE.test(raw.date)) {
    return errorResponse("VALIDATION_ERROR", "date must be YYYY-MM-DD.", 422, {
      upstream: { errors: { date: ["date must be YYYY-MM-DD."] } },
    });
  }
  if (!Array.isArray(raw.tasks)) {
    return errorResponse("VALIDATION_ERROR", "tasks must be a list.", 422, {
      upstream: { errors: { tasks: ["tasks must be a list."] } },
    });
  }

  // Forward only the fields the upstream defines, with ids coerced to integers.
  const tasks = raw.tasks.flatMap((entry) => {
    const e = entry as { task_id?: unknown; employee_ids?: unknown };
    if (!Number.isInteger(e?.task_id)) return [];
    const ids = Array.isArray(e.employee_ids)
      ? e.employee_ids.filter((id): id is number => Number.isInteger(id))
      : [];
    return [{ task_id: e.task_id as number, employee_ids: ids }];
  });

  return forwardJson(
    `${CLEANING_BASE_URL}/stores/${encodeURIComponent(storeId)}/assignments`,
    { method: "POST", headers: jsonHeaders(request), body: JSON.stringify({ date: raw.date, tasks }) },
    { retries: 0 }
  );
}
