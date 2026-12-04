import { NextRequest, NextResponse } from "next/server";
import {
  requireAuthorization,
  getAuthorizationHeader,
  fetchWithTimeout,
  errorResponse,
} from "@/app/api/_lib/auth";
import { OPERATIONS_API_URL } from "@/app/api/scheduling/_lib/proxy";
import {
  DEFAULT_INSIGHT_SELECTION,
  lastYearWeekStart,
  mergeInsights,
  selectedWeekStarts,
  type RawSalesInsights,
  type RawStaffingInsights,
} from "@/lib/scheduling/insights";

export const dynamic = "force-dynamic";

/**
 * GET /api/scheduling/stores/{storeId}/insights?week_start=YYYY-MM-DD[&today=YYYY-MM-DD][&weeks=YYYY-MM-DD,...]
 *
 * The history a manager wants while building a week: what each hour of each
 * weekday usually sells, and how many people were actually on the clock for it.
 *
 * Two services own the two halves, so this route asks both at once and joins
 * them: sales from LC_PIZZA_DATA, people from OperationsPizza. The weeks to
 * average over (`weeks`, week-start dates the manager ticked; without it the last
 * four complete business weeks, see `selectedWeekStarts`) are decided HERE and
 * sent to both, so the halves can never cover different days.
 *
 * Last year's matching week (the week on screen minus 364 days) is asked from the
 * sales service alone, in parallel, whatever weeks were ticked: it is shown beside
 * the expected sales, not averaged into them.
 *
 * Each half is optional. If one service is down the other still renders, and
 * `sources` says which one is missing. Only when BOTH fail is the request an
 * error.
 *
 * The user's own token goes to both: store access is checked upstream per
 * store, so a server-level token here would bypass it.
 */

const DATA_API_URL =
  process.env.DATA_API_URL ||
  process.env.NEXT_PUBLIC_DATA_API_URL ||
  "https://data.lcportal.cloud/api";

const TIMEOUT_MS = Number(process.env.OPERATIONS_TIMEOUT_MS) || 30_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STORE_RE = /^[A-Za-z0-9_-]{1,32}$/;

/**
 * The `weeks` query as a sorted, de-duplicated list. Null when it is absent or
 * empty (the caller then uses the default), "invalid" when any entry is not a date.
 */
function parseWeeks(raw: string | null): string[] | null | "invalid" {
  const entries = (raw ?? "").split(",").map((w) => w.trim()).filter(Boolean);
  if (entries.length === 0) return null;
  if (!entries.every((w) => DATE_RE.test(w))) return "invalid";
  return [...new Set(entries)].sort();
}

async function fetchJson<T>(
  request: NextRequest,
  url: string,
  authorization: string,
  signal: AbortSignal,
): Promise<T | null> {
  try {
    const res = await fetchWithTimeout(
      url,
      { method: "GET", headers: { Accept: "application/json", Authorization: authorization } },
      TIMEOUT_MS,
      signal,
    );
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string }> },
) {
  const authError = requireAuthorization(request);
  if (authError) return authError;

  const { storeId } = await params;
  if (!STORE_RE.test(storeId)) {
    return errorResponse("INVALID_REQUEST", "Invalid store.", 400);
  }

  const { searchParams } = new URL(request.url);
  const weekStart = searchParams.get("week_start") ?? "";
  const today = searchParams.get("today") ?? new Date().toISOString().slice(0, 10);

  if (!DATE_RE.test(weekStart) || !DATE_RE.test(today)) {
    return errorResponse("INVALID_REQUEST", "week_start and today must be YYYY-MM-DD.", 400);
  }

  const weeks = parseWeeks(searchParams.get("weeks"));
  if (weeks === "invalid") {
    return errorResponse("INVALID_REQUEST", "weeks must be a comma list of YYYY-MM-DD dates.", 400);
  }
  const weekList = weeks ?? selectedWeekStarts(DEFAULT_INSIGHT_SELECTION, weekStart, today);
  const query = `weeks=${weekList.join(",")}`;
  const lastYearStart = lastYearWeekStart(weekStart);
  const authorization = getAuthorizationHeader(request)!;
  const id = encodeURIComponent(storeId);

  const [sales, staffing, lastYear] = await Promise.all([
    fetchJson<RawSalesInsights>(
      request,
      `${DATA_API_URL}/reports/scheduling-insights/${id}?${query}`,
      authorization,
      request.signal,
    ),
    fetchJson<{ data: RawStaffingInsights }>(
      request,
      `${OPERATIONS_API_URL}/v1/stores/${id}/schedule/insights?${query}`,
      authorization,
      request.signal,
    ),
    fetchJson<RawSalesInsights>(
      request,
      `${DATA_API_URL}/reports/scheduling-insights/${id}?weeks=${lastYearStart}`,
      authorization,
      request.signal,
    ),
  ]);

  if (!sales && !staffing) {
    return errorResponse(
      "UPSTREAM_ERROR",
      "Could not load the staffing history. Try again in a moment.",
      502,
    );
  }

  return NextResponse.json(
    { data: mergeInsights(sales, staffing?.data ?? null, weekList, lastYear, lastYearStart) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
