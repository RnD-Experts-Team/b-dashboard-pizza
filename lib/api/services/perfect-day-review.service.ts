import { perfectDayGet } from "@/lib/api/services/perfect-day.service";
import type {
  OversightCounts,
  OversightMeta,
  OversightQuery,
  OversightTasksPage,
  OversightTasksQuery,
  OutcomeCounts,
} from "@/types/perfect-day-review.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Task review (overseers): component → hook → THIS → /api/data/oversight/** */
/*  (BFF) → Data engine. Every store in a path or a query is a store NUMBER.  */
/*  The `/all` twins serve holders of "review all tasks" (no store list).     */
/* ────────────────────────────────────────────────────────────────────────── */

const OUTCOME_KEYS = [
  "on_time",
  "late_done",
  "missed",
  "skipped",
  "rejected",
  "waiting",
  "overdue",
  "due_open",
  "upcoming",
  "total",
] as const;

const BASE = "/api/data/oversight";

const pathFor = (all: boolean | undefined, tasks: boolean): string => `${BASE}${all ? "/all" : ""}${tasks ? "/tasks" : ""}`;

/** The shared filter: stores, range and templates, as the BFF forwards them. */
function filterParams(query: OversightQuery): Record<string, unknown> {
  return {
    ...(query.stores?.length ? { stores: query.stores } : {}),
    from: query.from,
    to: query.to,
    ...(query.templates?.length ? { templates: query.templates } : {}),
  };
}

/** A count that is missing or not a number reads as 0. */
const count = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** Fills the outcome counts and the total of one row, keeping its keys. The newer ones (overdue, due_open, upcoming) read 0 from an older engine. */
function withCounts<T extends OutcomeCounts>(row: T): T {
  const counts = Object.fromEntries(OUTCOME_KEYS.map((key) => [key, count(row[key])]));
  return { ...row, ...counts };
}

const list = <T extends OutcomeCounts>(rows: T[] | undefined): T[] => (rows ?? []).map(withCounts);

/** A timestamp that is missing or empty reads as null. */
const stamp = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

const EMPTY_META: OversightMeta = { current_page: 1, last_page: 1, per_page: 0, total: 0 };

export const perfectDayReviewService = {
  /** Counts only: by store × day, template × day, store × template and user. */
  async getCounts(query: OversightQuery, signal?: AbortSignal): Promise<OversightCounts> {
    const raw = await perfectDayGet<Partial<OversightCounts>>(pathFor(query.all, false), filterParams(query), signal);
    return {
      // An older engine sends no clock: the browser's stands in for it.
      as_of: stamp(raw.as_of) ?? new Date().toISOString(),
      by_store_day: list(raw.by_store_day).map((row) => ({ ...row, oldest_overdue_at: stamp(row.oldest_overdue_at) })),
      by_template_day: list(raw.by_template_day),
      by_store_template: list(raw.by_store_template).map((row) => ({ ...row, oldest_overdue_at: stamp(row.oldest_overdue_at) })),
      by_user: list(raw.by_user).map((row) => ({ ...row, stores: row.stores ?? [] })),
    };
  },

  /** Instances without steps, 50 per page. Default outcomes: everything except on time, overdue ones first (`outcome[]=overdue` asks for them alone). */
  async getTasks(query: OversightTasksQuery, signal?: AbortSignal): Promise<OversightTasksPage> {
    const params = {
      ...filterParams(query),
      ...(query.outcomes?.length ? { outcome: query.outcomes } : {}),
      ...(query.userId != null ? { user_id: query.userId } : {}),
      ...(query.page ? { page: query.page } : {}),
    };
    const raw = await perfectDayGet<Partial<OversightTasksPage>>(pathFor(query.all, true), params, signal);
    return { data: raw.data ?? [], meta: raw.meta ?? EMPTY_META };
  },
};
