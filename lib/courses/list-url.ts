import type { Course, CourseListQuery, CourseStatus } from "@/types/courses.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The course list's filters ⇄ URL query string, and filters → API query.   */
/*  Pure, no React. The URL form is what makes a filtered list linkable and  */
/*  reload-safe. The home page keeps `?tab=`; these keys sit next to it.     */
/* ────────────────────────────────────────────────────────────────────────── */

export const COURSE_STATUSES: readonly CourseStatus[] = ["draft", "published", "archived"];

/**
 * "Progress" filter: courses with at least one person in this state. The API has
 * no such filter, so the Manage tab applies it itself to the loaded courses
 * (`matchesProgress`) and asks for a full page while it is on.
 */
export const COURSE_PROGRESS_FILTERS = ["not_started", "in_progress", "completed", "overdue"] as const;
export type CourseProgressFilter = (typeof COURSE_PROGRESS_FILTERS)[number];

export const DEFAULT_PER_PAGE = 25;
/** `GET courses` accepts 1–100. */
export const MAX_PER_PAGE = 100;
/** Offered in the pager (the same set Tickets offers, so the control looks alike). */
export const PER_PAGE_OPTIONS = [10, 25, 50, 100] as const;

export interface CourseListFilters {
  /** `null` = every status. The API takes ONE status, not a list. */
  status: CourseStatus | null;
  search: string;
  /** A store code such as `03795-00001`: the counts then cover only that store's people. `null` = all. */
  store: string | null;
  /** A course type id; `null` = every type. */
  courseTypeId: number | null;
  /** `null` = any. Applied in the browser, see `COURSE_PROGRESS_FILTERS`. */
  progress: CourseProgressFilter | null;
  /** In the course library or not; `null` = both. */
  visibility: "public" | "private" | null;
  page: number;
  perPage: number;
}

export const EMPTY_COURSE_FILTERS: CourseListFilters = {
  status: null,
  search: "",
  store: null,
  courseTypeId: null,
  progress: null,
  visibility: null,
  page: 1,
  perPage: DEFAULT_PER_PAGE,
};

/** The URL keys this module owns (the home page clears them when the tab changes). */
export const COURSE_FILTER_KEYS = ["q", "status", "store", "type", "progress", "public", "page", "per_page"] as const;

function positiveInt(raw: string | null, fallback: number): number {
  const n = raw ? Number(raw) : NaN;
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function isStatus(value: string | null): value is CourseStatus {
  return value !== null && (COURSE_STATUSES as readonly string[]).includes(value);
}

function isProgress(value: string | null): value is CourseProgressFilter {
  return value !== null && (COURSE_PROGRESS_FILTERS as readonly string[]).includes(value);
}

export function filtersFromParams(params: URLSearchParams): CourseListFilters {
  const status = params.get("status");
  const store = (params.get("store") ?? "").trim();
  const progress = params.get("progress");
  const visibility = params.get("public");
  return {
    status: isStatus(status) ? status : null,
    search: params.get("q") ?? "",
    store: store || null,
    courseTypeId: positiveInt(params.get("type"), 0) || null,
    progress: isProgress(progress) ? progress : null,
    visibility: visibility === "1" ? "public" : visibility === "0" ? "private" : null,
    page: positiveInt(params.get("page"), 1),
    perPage: Math.min(MAX_PER_PAGE, positiveInt(params.get("per_page"), DEFAULT_PER_PAGE)),
  };
}

/** Writes the filters into a copy of `base`, keeping unrelated keys such as `tab`. */
export function filtersToParams(
  filters: CourseListFilters,
  base?: URLSearchParams,
): URLSearchParams {
  const out = new URLSearchParams(base);
  const set = (key: string, value: string | null) =>
    value ? out.set(key, value) : out.delete(key);
  set("status", filters.status);
  set("store", filters.store);
  set("type", filters.courseTypeId ? String(filters.courseTypeId) : null);
  set("progress", filters.progress);
  set("public", filters.visibility && (filters.visibility === "public" ? "1" : "0"));
  set("q", filters.search.trim());
  set("page", filters.page > 1 ? String(filters.page) : null);
  set("per_page", filters.perPage !== DEFAULT_PER_PAGE ? String(filters.perPage) : null);
  return out;
}

/** What `GET courses` is asked. Only set values are sent. */
export function filtersToQuery(filters: CourseListFilters): CourseListQuery {
  // Progress is judged in the browser, so it needs every course in one go.
  const query: CourseListQuery = filters.progress
    ? { page: 1, per_page: MAX_PER_PAGE }
    : { page: filters.page, per_page: filters.perPage };
  if (filters.status) query.status = filters.status;
  if (filters.store) query.store = filters.store;
  if (filters.courseTypeId) query.course_type_id = filters.courseTypeId;
  const search = filters.search.trim();
  if (search) query.search = search;
  if (filters.visibility) query.public = filters.visibility === "public" ? 1 : 0;
  return query;
}

/** How many filters narrow the list (page and page size don't count). */
export function activeFilterCount(filters: CourseListFilters): number {
  return (
    (filters.status ? 1 : 0) +
    (filters.store ? 1 : 0) +
    (filters.courseTypeId ? 1 : 0) +
    (filters.progress ? 1 : 0) +
    (filters.visibility ? 1 : 0) +
    (filters.search.trim() ? 1 : 0)
  );
}

/** Does anyone on this course sit in the given state? A course with no counts never matches. */
export function matchesProgress(course: Course, progress: CourseProgressFilter | null): boolean {
  if (!progress) return true;
  return (course.counts?.[progress] ?? 0) > 0;
}
