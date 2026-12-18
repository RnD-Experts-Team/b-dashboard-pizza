import type { TaskCategory, TaskInstance } from "./perfect-day.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Task review (overseers): wire types of GET /engine/oversight[/all] and    */
/*  GET /engine/oversight[/all]/tasks. Snake_case, as the Data engine sends   */
/*  them. Contract: docs/PERFECT-DAY.md "Oversight".                          */
/* ────────────────────────────────────────────────────────────────────────── */

/** What a task of the range came to; the filter of the sheet lists. `on_time` is off by default. */
/** `overdue` = still open past `late_at` (as of the answer's `as_of`); listed first by default. */
export const OVERSIGHT_OUTCOMES = ["overdue", "late", "missed", "skipped", "rejected", "waiting", "on_time"] as const;
export type OversightOutcome = (typeof OVERSIGHT_OUTCOMES)[number];

/** The six outcomes of a group of tasks, plus how many there were. */
export interface OutcomeCounts {
  on_time: number;
  /** Done, but after `late_at`. */
  late_done: number;
  missed: number;
  skipped: number;
  rejected: number;
  /** Sent for approval, no decision yet. */
  waiting: number;
  /** Still open and past `late_at`, as of `as_of`. */
  overdue: number;
  /** Still open, due passed, not late yet. */
  due_open: number;
  /** Still open, due in the future. */
  upcoming: number;
  total: number;
}

export interface StoreDayCounts extends OutcomeCounts {
  /** Store number. */
  store_id: string;
  store_name?: string | null;
  /** YYYY-MM-DD */
  date: string;
  /** The `late_at` of the oldest task still overdue; null when none. */
  oldest_overdue_at: string | null;
}

export interface TemplateDayCounts extends OutcomeCounts {
  template_id: number;
  template_name?: string;
  category?: TaskCategory;
  /** YYYY-MM-DD */
  date: string;
}

export interface StoreTemplateCounts extends OutcomeCounts {
  store_id: string;
  store_name?: string | null;
  template_id: number;
  template_name?: string;
  category?: TaskCategory;
  oldest_overdue_at: string | null;
}

/** `missed` counts only `each_manager` tasks that had an `assigned_user_id`. */
export interface UserCounts extends OutcomeCounts {
  user_id: number;
  name: string;
  /** Store numbers the person worked in the range. */
  stores: string[];
}

/** The counts answer: four groupings of the same tasks. */
export interface OversightCounts {
  /** Server clock (ISO) the overdue counts were taken at. */
  as_of: string;
  by_store_day: StoreDayCounts[];
  by_template_day: TemplateDayCounts[];
  by_store_template: StoreTemplateCounts[];
  by_user: UserCounts[];
}

/** A task of the list: no steps, plus how many proofs it holds. */
export type OversightTask = Omit<TaskInstance, "steps"> & {
  proofs_count: number;
  store_name?: string | null;
};

export interface OversightMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

/** 50 per page. */
export interface OversightTasksPage {
  data: OversightTask[];
  meta: OversightMeta;
}

/** What both reads take. `all` picks the store-less `/all` twin (holders of "review all tasks"). */
export interface OversightQuery {
  /** Store numbers; the stores whose scoped probe passed, or an optional filter in `all` mode. */
  stores?: string[];
  /** YYYY-MM-DD */
  from: string;
  /** YYYY-MM-DD */
  to: string;
  /** Template ids. */
  templates?: number[];
  all?: boolean;
}

export interface OversightTasksQuery extends OversightQuery {
  /** Default on the server: everything except `on_time`. */
  outcomes?: OversightOutcome[];
  userId?: number;
  page?: number;
}
