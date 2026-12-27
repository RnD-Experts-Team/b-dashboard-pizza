import type {
  EnrollmentSource,
  ReportQuery,
  ReportSort,
  ReportStatusFilter,
  SortDirection,
} from "@/types/courses.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  One course's report: filters, sort and paging ⇄ URL, and → API query.    */
/*  Pure, no React. The URL form makes a filtered, sorted page linkable and  */
/*  reload-safe (and is what the Excel export is built from).                */
/* ────────────────────────────────────────────────────────────────────────── */

/** `overdue` is a filter, not a status: an open enrollment past its due date. */
export const REPORT_STATUSES: readonly ReportStatusFilter[] = [
  "not_started",
  "in_progress",
  "completed",
  "overdue",
];

export const REPORT_SORTS: readonly ReportSort[] = [
  "name",
  "store",
  "status",
  "due_date",
  "progress",
  "quiz_score",
  "completed_at",
  "last_activity_at",
];

/** For these the interesting end is the big / recent one, so the first click sorts descending. */
const DESC_FIRST: ReadonlySet<ReportSort> = new Set([
  "progress",
  "quiz_score",
  "completed_at",
  "last_activity_at",
]);

export const REPORT_DEFAULT_PER_PAGE = 25;
/** `GET course-reports/{id}` accepts 1–200. */
export const REPORT_MAX_PER_PAGE = 200;

export interface ReportFilters {
  /** One kind of learner at a time: assigned people, or those who started it themselves. */
  source: EnrollmentSource;
  /** `null` = everyone. */
  status: ReportStatusFilter | null;
  search: string;
  /** A store code; the summary cards then cover only that store. */
  store: string | null;
  /** `null` = the server's own order. */
  sort: ReportSort | null;
  direction: SortDirection;
  page: number;
  perPage: number;
}

export const EMPTY_REPORT_FILTERS: ReportFilters = {
  source: "assigned",
  status: null,
  search: "",
  store: null,
  sort: null,
  direction: "asc",
  page: 1,
  perPage: REPORT_DEFAULT_PER_PAGE,
};

function positiveInt(raw: string | null, fallback: number): number {
  const n = raw ? Number(raw) : NaN;
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function reportFiltersFromParams(params: URLSearchParams): ReportFilters {
  const status = params.get("status");
  const sort = params.get("sort");
  const dir = params.get("dir");
  const store = (params.get("store") ?? "").trim();
  const validSort = REPORT_SORTS.find((s) => s === sort) ?? null;
  return {
    source: params.get("source") === "self" ? "self" : "assigned",
    status: REPORT_STATUSES.find((s) => s === status) ?? null,
    search: params.get("q") ?? "",
    store: store || null,
    sort: validSort,
    direction: dir === "desc" ? "desc" : dir === "asc" ? "asc" : validSort && DESC_FIRST.has(validSort) ? "desc" : "asc",
    page: positiveInt(params.get("page"), 1),
    perPage: Math.min(REPORT_MAX_PER_PAGE, positiveInt(params.get("per_page"), REPORT_DEFAULT_PER_PAGE)),
  };
}

/** Writes the filters into a copy of `base`, keeping unrelated keys. */
export function reportFiltersToParams(filters: ReportFilters, base?: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams(base);
  const set = (key: string, value: string | null) => (value ? out.set(key, value) : out.delete(key));
  set("source", filters.source === "self" ? "self" : null);
  set("status", filters.status);
  set("store", filters.store);
  set("q", filters.search.trim());
  set("sort", filters.sort);
  set("dir", filters.sort ? filters.direction : null);
  set("page", filters.page > 1 ? String(filters.page) : null);
  set("per_page", filters.perPage !== REPORT_DEFAULT_PER_PAGE ? String(filters.perPage) : null);
  return out;
}

/** What `GET course-reports/{id}` is asked. Only set values are sent. */
export function reportFiltersToQuery(filters: ReportFilters): ReportQuery {
  return { ...reportFiltersToExportQuery(filters), page: filters.page, per_page: filters.perPage };
}

/**
 * What the Excel export is asked: the SAME filters and sort, but no paging —
 * the file holds the whole filtered list, not the page on screen.
 */
export function reportFiltersToExportQuery(filters: ReportFilters): Omit<ReportQuery, "page" | "per_page"> {
  const query: Omit<ReportQuery, "page" | "per_page"> = {};
  // A self-started course has no due date: `status=overdue` is refused (422) there.
  const self = filters.source === "self";
  if (self) query.source = "self";
  if (filters.status && !(self && filters.status === "overdue")) query.status = filters.status;
  if (filters.store) query.store = filters.store;
  const search = filters.search.trim();
  if (search) query.search = search;
  if (filters.sort && !(self && filters.sort === "due_date")) {
    query.sort = filters.sort;
    query.direction = filters.direction;
  }
  return query;
}

/** How many filters narrow the list (sort and paging don't count). */
export function activeReportFilterCount(filters: ReportFilters): number {
  return (filters.status ? 1 : 0) + (filters.store ? 1 : 0) + (filters.search.trim() ? 1 : 0);
}

/** Clicking a column header: the same column flips, a new one starts at its natural end. */
export function nextSort(filters: ReportFilters, key: ReportSort): Pick<ReportFilters, "sort" | "direction"> {
  if (filters.sort === key) return { sort: key, direction: filters.direction === "asc" ? "desc" : "asc" };
  return { sort: key, direction: DESC_FIRST.has(key) ? "desc" : "asc" };
}
