import type { DisplayStatus, TaskCategory, TaskInstance } from "@/types/perfect-day.types";
import { MINUTES_PER_DAY, MS_PER_MINUTE } from "./constants";
import { addDaysIso } from "./dates";
import { lateSinceMs, minutesSince } from "./row-facts";
import { displayStatus, timeMs } from "./status";
import { taskName } from "./task-name";

/* ────────────────────────────────────────────────────────────────────────── */
/*  History tab, pure logic: what happened to each task of a range, the       */
/*  figures and deltas of the summary, the filters and the worst tasks.       */
/*  The words and the colours are made by components/perfect-day/history/.    */
/* ────────────────────────────────────────────────────────────────────────── */

/** History opens on the last 7 days, today included. */
export const HISTORY_DEFAULT_DAYS = 7;
/** A day card shows this many rows, the rest behind "Show all". */
export const HISTORY_ROW_LIMIT = 8;
/** "Most often late or missed" lists this many tasks. */
export const WORST_LIMIT = 3;

const PERCENT = 100;
const MS_PER_DAY = MINUTES_PER_DAY * MS_PER_MINUTE;
/** `Date.UTC` counts months from 0. */
const MONTH_INDEX_OFFSET = 1;

/* ── What happened to a task ───────────────────────────────────────────── */

/**
 * `onTime` and `doneLate` are finished, `overdue` is open past its late time, `open` is open and
 * not late yet (today's tasks that are still to come).
 */
export type Outcome = "onTime" | "doneLate" | "missed" | "skipped" | "overdue" | "open" | "cancelled";

export const OUTCOMES: readonly Outcome[] = ["onTime", "doneLate", "missed", "skipped", "overdue", "open", "cancelled"];

export type OutcomeCounts = Record<Outcome, number>;

export interface HistoryItem {
  task: TaskInstance;
  outcome: Outcome;
}

/** A finished task is `onTime` until `was_late` says it was not. */
const OUTCOME_BY_STATUS: Record<DisplayStatus, Outcome> = {
  done: "onTime",
  waiting_approval: "onTime",
  rejected: "onTime",
  missed: "missed",
  skipped: "skipped",
  cancelled: "cancelled",
  late: "overdue",
  upcoming: "open",
  open: "open",
  soon: "open",
  due: "open",
};

export function outcomeOf(task: TaskInstance, nowMs: number): Outcome {
  const base = OUTCOME_BY_STATUS[displayStatus(task, nowMs)];
  return base === "onTime" && task.was_late ? "doneLate" : base;
}

export const toItems = (tasks: readonly TaskInstance[], nowMs: number): HistoryItem[] => tasks.map((task) => ({ task, outcome: outcomeOf(task, nowMs) }));

const emptyCounts = (): OutcomeCounts => ({ onTime: 0, doneLate: 0, missed: 0, skipped: 0, overdue: 0, open: 0, cancelled: 0 });

export const countOutcomes = (items: readonly HistoryItem[]): OutcomeCounts =>
  items.reduce<OutcomeCounts>((counts, { outcome }) => ({ ...counts, [outcome]: counts[outcome] + 1 }), emptyCounts());

/** The tasks the on time share is judged on: finished, finished late, missed, or still open past late. */
export const judgedOf = (counts: OutcomeCounts): number => counts.onTime + counts.doneLate + counts.missed + counts.overdue;

/** On time ÷ (on time + done late + missed + open past late), a whole percent; null when nothing was judged. */
export function onTimePercent(counts: OutcomeCounts): number | null {
  const judged = judgedOf(counts);
  return judged === 0 ? null : Math.round((counts.onTime / judged) * PERCENT);
}

/* ── The summary figures and their change ──────────────────────────────── */

export type MetricKey = "onTime" | "doneLate" | "missed" | "skipped";
export const METRIC_KEYS: readonly MetricKey[] = ["onTime", "doneLate", "missed", "skipped"];

type Better = "higher" | "lower";
export type DeltaTone = "better" | "worse" | "same";

export interface Delta {
  /** Current minus previous: points for the percent, tasks for the counts. */
  diff: number;
  tone: DeltaTone;
}

export interface Metric {
  key: MetricKey;
  /** A percent for `onTime`, a count for the rest; null when there is nothing to judge. */
  value: number | null;
  previous: number | null;
  delta: Delta | null;
  /** The tasks behind the percent ("112 of 130"); only `onTime` has them. */
  of: { count: number; total: number } | null;
}

const METRIC_BETTER: Record<MetricKey, Better> = { onTime: "higher", doneLate: "lower", missed: "lower", skipped: "lower" };

const METRIC_VALUE: Record<MetricKey, (counts: OutcomeCounts) => number | null> = {
  onTime: onTimePercent,
  doneLate: (counts) => counts.doneLate,
  missed: (counts) => counts.missed,
  skipped: (counts) => counts.skipped,
};

export function deltaOf(current: number | null, previous: number | null, better: Better): Delta | null {
  if (current === null || previous === null) return null;
  const diff = current - previous;
  const gain = better === "higher" ? diff : -diff;
  if (gain > 0) return { diff, tone: "better" };
  if (gain < 0) return { diff, tone: "worse" };
  return { diff, tone: "same" };
}

/** The four tiles. `previous` is the range before, of the same length; null while it loads or failed. */
export function summaryMetrics(current: OutcomeCounts, previous: OutcomeCounts | null): Metric[] {
  return METRIC_KEYS.map((key) => {
    const value = METRIC_VALUE[key](current);
    const before = previous ? METRIC_VALUE[key](previous) : null;
    return {
      key,
      value,
      previous: before,
      delta: deltaOf(value, before, METRIC_BETTER[key]),
      of: key === "onTime" ? { count: current.onTime, total: judgedOf(current) } : null,
    };
  });
}

/* ── Days of a range ───────────────────────────────────────────────────── */

export interface DateRange {
  from: string;
  to: string;
}

/** Whichever order the two pickers were set in, the earlier day first. */
export const orderedRange = (a: string, b: string): DateRange => (a <= b ? { from: a, to: b } : { from: b, to: a });

const utcDay = (iso: string): number => {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year, month - MONTH_INDEX_OFFSET, day);
};

/** How many calendar days the range holds, both ends included. */
export const daysInRange = ({ from, to }: DateRange): number => Math.round((utcDay(to) - utcDay(from)) / MS_PER_DAY) + 1;

/** Every day of the range, oldest first. */
export const rangeDays = (range: DateRange): string[] => Array.from({ length: daysInRange(range) }, (_, index) => addDaysIso(range.from, index));

/** The range right before this one, of the same length. */
export function previousRange(range: DateRange): DateRange {
  const length = daysInRange(range);
  return { from: addDaysIso(range.from, -length), to: addDaysIso(range.from, -1) };
}

/** The last HISTORY_DEFAULT_DAYS days, ending on `today`. */
export const defaultRange = (today: string): DateRange => ({ from: addDaysIso(today, -(HISTORY_DEFAULT_DAYS - 1)), to: today });

/** A local Date for a "YYYY-MM-DD" day (never `new Date("YYYY-MM-DD")`, which is UTC). */
export function localDateOf(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - MONTH_INDEX_OFFSET, day);
}

/* ── Day cards ─────────────────────────────────────────────────────────── */

/** Worst first, so what went wrong is never behind "Show all". */
const SEVERITY_ORDER: readonly Outcome[] = ["missed", "overdue", "doneLate", "skipped", "open", "onTime", "cancelled"];
const severityOf = (outcome: Outcome): number => SEVERITY_ORDER.indexOf(outcome);

const NO_TIME = Number.MAX_SAFE_INTEGER;

/** Worst outcomes first, then by due time. */
export const sortRows = (items: readonly HistoryItem[]): HistoryItem[] =>
  [...items].sort(
    (a, b) =>
      severityOf(a.outcome) - severityOf(b.outcome) || (timeMs(a.task.due_at) ?? NO_TIME) - (timeMs(b.task.due_at) ?? NO_TIME) || a.task.id - b.task.id,
  );

export interface DayStats {
  /** Tasks of the day, cancelled ones left out. */
  total: number;
  done: number;
  /** Done late, and open past late. */
  late: number;
  missed: number;
  skipped: number;
  counts: OutcomeCounts;
}

export function statsOfCounts(counts: OutcomeCounts): DayStats {
  return {
    total: OUTCOMES.reduce((sum, outcome) => sum + counts[outcome], 0) - counts.cancelled,
    done: counts.onTime + counts.doneLate,
    late: counts.doneLate + counts.overdue,
    missed: counts.missed,
    skipped: counts.skipped,
    counts,
  };
}

export const dayStatsOf = (items: readonly HistoryItem[]): DayStats => statsOfCounts(countOutcomes(items));

export interface DayGroup {
  date: string;
  items: HistoryItem[];
  stats: DayStats;
}

/**
 * The days that have rows, newest first, each with its rows worst first. The figures of a day count
 * every task of it that passes `scoped` (area, search, task), not only the rows a status chip keeps.
 */
export function groupByDay(rows: readonly HistoryItem[], scoped: readonly HistoryItem[]): DayGroup[] {
  const dates = [...new Set(rows.map((item) => item.task.business_date))].sort().reverse();
  return dates.map((date) => ({
    date,
    items: sortRows(rows.filter((item) => item.task.business_date === date)),
    stats: dayStatsOf(scoped.filter((item) => item.task.business_date === date)),
  }));
}

/** What one day column of the summary draws, bottom to top. */
export type BarSegment = "onTime" | "doneLate" | "overdue" | "missed" | "skipped" | "open";
export const BAR_SEGMENTS: readonly BarSegment[] = ["onTime", "doneLate", "overdue", "missed", "skipped", "open"];

/** Tasks per segment; cancelled ones are not drawn. */
export const barCounts = (counts: OutcomeCounts): Record<BarSegment, number> => ({
  onTime: counts.onTime,
  doneLate: counts.doneLate,
  overdue: counts.overdue,
  missed: counts.missed,
  skipped: counts.skipped,
  open: counts.open,
});

/* ── Filters ───────────────────────────────────────────────────────────── */

export type StatusFilter = "all" | "late" | "missed" | "skipped" | "done";
export const STATUS_FILTERS: readonly StatusFilter[] = ["all", "late", "missed", "skipped", "done"];

const FILTER_OUTCOMES: Record<StatusFilter, readonly Outcome[]> = {
  all: OUTCOMES,
  late: ["doneLate", "overdue"],
  missed: ["missed"],
  skipped: ["skipped"],
  done: ["onTime", "doneLate"],
};

export interface HistoryFilters {
  status: StatusFilter;
  area: TaskCategory | null;
  query: string;
  /** One task (template) the list is narrowed to. */
  templateId: number | null;
}

export const NO_FILTERS: HistoryFilters = { status: "all", area: null, query: "", templateId: null };

export const hasFilters = (filters: HistoryFilters): boolean =>
  filters.status !== "all" || filters.area !== null || filters.query.trim() !== "" || filters.templateId !== null;

/** The text a search looks in: task, subject, report type and every person on the task. */
function searchText(task: TaskInstance): string {
  const people = [task.completed_by, task.skipped_by, task.created_by, task.approval?.decided_by].map((person) => person?.name);
  return [taskName(task), task.details, task.left_by?.name, task.left_for?.name, task.subject_name, task.report_type?.label, ...people].filter(Boolean).join(" ").toLocaleLowerCase();
}

/** Everything but the status chip: the chips show how many tasks each would keep. */
export function matchesScope({ task }: HistoryItem, filters: HistoryFilters): boolean {
  const query = filters.query.trim().toLocaleLowerCase();
  return (
    (filters.area === null || task.template.category === filters.area) &&
    (filters.templateId === null || task.template.id === filters.templateId) &&
    (query === "" || searchText(task).includes(query))
  );
}

export const matchesStatus = ({ outcome }: HistoryItem, status: StatusFilter): boolean => FILTER_OUTCOMES[status].includes(outcome);

/** Only the chips of what went wrong carry a count: All and Done would just repeat the total. */
export const COUNTED_FILTERS: readonly StatusFilter[] = ["late", "missed", "skipped"];

/** How many tasks each counted chip would show, under the other filters. */
export const statusCounts = (scoped: readonly HistoryItem[]): Partial<Record<StatusFilter, number>> =>
  Object.fromEntries(COUNTED_FILTERS.map((status) => [status, scoped.filter((item) => matchesStatus(item, status)).length]));

const AREA_ORDER: readonly TaskCategory[] = ["cash", "people", "scheduling", "store", "inventory", "ordering", "cleaning", "reporting"];

/** The areas the range has tasks in, in the usual order. */
export function areasOf(items: readonly HistoryItem[]): TaskCategory[] {
  const present = new Set(items.map((item) => item.task.template.category));
  return AREA_ORDER.filter((area) => present.has(area));
}

/* ── The worst tasks ───────────────────────────────────────────────────── */

export interface WorstTask {
  templateId: number;
  name: string;
  category: TaskCategory;
  icon: string | null;
  /** Done late, and open past late. */
  late: number;
  /** Of those, the ones still open past late: they make the count red. */
  overdue: number;
  missed: number;
}

/** The tasks (templates) most often late or missed in the range, with their counts. */
export function worstTasks(items: readonly HistoryItem[], limit: number = WORST_LIMIT): WorstTask[] {
  const ids = [...new Set(items.map((item) => item.task.template.id))];
  return ids
    .map((templateId): WorstTask => {
      const own = items.filter((item) => item.task.template.id === templateId);
      const { template } = own[0].task;
      const counts = countOutcomes(own);
      return { templateId, name: template.name, category: template.category, icon: template.icon, late: counts.doneLate + counts.overdue, overdue: counts.overdue, missed: counts.missed };
    })
    .filter((worst) => worst.late + worst.missed > 0)
    .sort((a, b) => b.late + b.missed - (a.late + a.missed) || b.missed - a.missed || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/* ── One row ───────────────────────────────────────────────────────────── */

/** Minutes a finished task ran past its late time; null when it was not late. */
export function lateByMinutes(task: TaskInstance): number | null {
  const lateSince = lateSinceMs(task);
  const completed = timeMs(task.completed_at);
  if (!task.was_late || lateSince === null || completed === null) return null;
  return Math.max(1, minutesSince(lateSince, completed));
}
