import { differenceInCalendarDays } from "date-fns";
import { dayKey, startOfWeek } from "@/lib/calendar/dates";
import type {
  OutcomeCounts,
  OversightCounts,
  OversightOutcome,
  OversightTask,
} from "@/types/perfect-day-review.types";
import type { TaskCategory } from "@/types/perfect-day.types";
import { MS_PER_MINUTE } from "./constants";
import { addDaysIso, todayIso } from "./dates";
import { timeMs } from "./status";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Task review: the maths of the page, with no React in it.                  */
/*                                                                            */
/*  An open task past its late time is OVERDUE, and overdue drives the page:  */
/*  the story, the red, the sort. On time = on_time / (on_time + late_done +  */
/*  overdue + missed). Rows are sorted worst first: more overdue, then more   */
/*  missed, more late, then a lower on-time rate. Comparisons are against the */
/*  previous 7 days (or the previous period of the same length when the range */
/*  is longer), scaled to the size of the range.                              */
/* ────────────────────────────────────────────────────────────────────────── */

const PERCENT = 100;
const DAYS_PER_WEEK = 7;

/** The marks of a row cover this many days, ending on the range's last day. */
export const MARK_DAYS = 7;
/** The period compared against is never shorter than this many days: a week. */
export const BASELINE_WEEK_DAYS = 7;
/** While the range includes today the review asks again at this pace (overdue is time driven). */
export const REFRESH_MS = 60_000;
/** "What slips" shows this many chips, the rest as "+N". */
export const SLIP_CHIP_LIMIT = 3;
/** A task group of the store view shows this many members, the rest behind "Show N more". */
export const GROUP_MEMBER_LIMIT = 3;
/** "Done on time" in the store view shows this many rows, the rest behind "Show all". */
export const FINISHED_PREVIEW = 3;

/* ── Counts ──────────────────────────────────────────────────────────────── */

export const EMPTY_COUNTS: OutcomeCounts = {
  on_time: 0,
  late_done: 0,
  missed: 0,
  skipped: 0,
  rejected: 0,
  waiting: 0,
  overdue: 0,
  due_open: 0,
  upcoming: 0,
  total: 0,
};

const addCounts = (a: OutcomeCounts, b: OutcomeCounts): OutcomeCounts => ({
  on_time: a.on_time + b.on_time,
  late_done: a.late_done + b.late_done,
  missed: a.missed + b.missed,
  skipped: a.skipped + b.skipped,
  rejected: a.rejected + b.rejected,
  waiting: a.waiting + b.waiting,
  overdue: a.overdue + b.overdue,
  due_open: a.due_open + b.due_open,
  upcoming: a.upcoming + b.upcoming,
  total: a.total + b.total,
});

export const sumCounts = (rows: readonly OutcomeCounts[]): OutcomeCounts => rows.reduce(addCounts, EMPTY_COUNTS);

/** Tasks the on-time rate is judged on: finished in time, finished late, still open past late, or never finished. */
export const judged = (c: OutcomeCounts): number => c.on_time + c.late_done + c.overdue + c.missed;

/** 0..1, or null when nothing was judged. */
export const onTimeRate = (c: OutcomeCounts): number | null => (judged(c) === 0 ? null : c.on_time / judged(c));

/** Whole percent, or null when nothing was judged. */
export function onTimePercent(c: OutcomeCounts): number | null {
  const rate = onTimeRate(c);
  return rate === null ? null : Math.round(rate * PERCENT);
}

/** Done, late ones included. */
export const doneCount = (c: OutcomeCounts): number => c.on_time + c.late_done;

/** Open and not late yet: due now or still to come. */
export const toComeCount = (c: OutcomeCounts): number => c.due_open + c.upcoming;

/** Everything a reviewer should look at: overdue, done late, missed, waiting, skipped, rejected. */
export const attention = (c: OutcomeCounts): number => c.overdue + c.late_done + c.missed + c.waiting + c.skipped + c.rejected;

export const needsLook = (c: OutcomeCounts): boolean => attention(c) > 0;

/** Points up or down against the previous period; null when either side has nothing to judge. */
export function deltaPoints(current: OutcomeCounts, previous: OutcomeCounts | null): number | null {
  if (!previous) return null;
  const now = onTimePercent(current);
  const before = onTimePercent(previous);
  return now === null || before === null ? null : now - before;
}

/** Worst first: more overdue, more missed, more late, then a lower on-time rate (no rate sorts last). */
export function compareWorstFirst(a: OutcomeCounts, b: OutcomeCounts): number {
  const bestRate = 1;
  return (
    b.overdue - a.overdue ||
    b.missed - a.missed ||
    b.late_done - a.late_done ||
    (onTimeRate(a) ?? bestRate) - (onTimeRate(b) ?? bestRate)
  );
}

/** The chip counts of a store, person or template view. */
export function outcomeCountOf(c: OutcomeCounts, outcome: OversightOutcome): number {
  const byOutcome: Record<OversightOutcome, number> = {
    overdue: c.overdue,
    late: c.late_done,
    missed: c.missed,
    skipped: c.skipped,
    rejected: c.rejected,
    waiting: c.waiting,
    on_time: c.on_time,
  };
  return byOutcome[outcome];
}

/* ── Dates ───────────────────────────────────────────────────────────────── */

export interface DateRange {
  from: string;
  to: string;
}

const localDate = (iso: string): Date => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Calendar days from `from` to `to`, both included. */
export const daysInRange = (range: DateRange): number => differenceInCalendarDays(localDate(range.to), localDate(range.from)) + 1;

/** Every day of the range, with no cap. */
export const eachDay = (range: DateRange): string[] => Array.from({ length: daysInRange(range) }, (_, i) => addDaysIso(range.from, i));

/** The range still runs today or later: its open tasks are still moving. */
export const isLive = (range: DateRange, today: string = todayIso()): boolean => range.to >= today;

/** The range holds today. */
export const includesDay = (range: DateRange, day: string): boolean => range.from <= day && day <= range.to;

/**
 * What a range is compared against: the previous 7 days, or the previous period of the same length
 * when the range is longer. It ends the day before the range starts.
 */
export function baselineRange(range: DateRange): DateRange {
  const length = Math.max(daysInRange(range), BASELINE_WEEK_DAYS);
  const to = addDaysIso(range.from, -1);
  return { from: addDaysIso(to, -(length - 1)), to };
}

/** How many baseline periods fit in the range: 1/7 for a day against 7 days, 1 for a week against a week. */
export const baselineScale = (range: DateRange): number => daysInRange(range) / daysInRange(baselineRange(range));

/** The seven days ending on the range's last day: what the marks of a row show. */
export const markWindow = (range: DateRange): DateRange => ({ from: addDaysIso(range.to, -(MARK_DAYS - 1)), to: range.to });

export type PeriodPreset = "today" | "thisWeek" | "lastWeek" | "thisMonth";

export const PERIOD_PRESETS: readonly PeriodPreset[] = ["today", "thisWeek", "lastWeek", "thisMonth"];

/** First day of the stores' business week (Tuesday) that holds `iso`. */
const weekStartOf = (iso: string): string => dayKey(startOfWeek(localDate(iso)));

const monthStartOf = (iso: string): string => `${iso.slice(0, "YYYY-MM".length)}-01`;

/** The inclusive day range a preset means on `today`. */
export function presetRange(preset: PeriodPreset, today: string = todayIso()): DateRange {
  const weekStart = weekStartOf(today);
  const byPreset: Record<PeriodPreset, () => DateRange> = {
    today: () => ({ from: today, to: today }),
    thisWeek: () => ({ from: weekStart, to: today }),
    lastWeek: () => ({ from: addDaysIso(weekStart, -DAYS_PER_WEEK), to: addDaysIso(weekStart, -1) }),
    thisMonth: () => ({ from: monthStartOf(today), to: today }),
  };
  return byPreset[preset]();
}

/** The preset a range is, or null for a custom one. */
export function matchPeriod(range: DateRange, today: string = todayIso()): PeriodPreset | null {
  return PERIOD_PRESETS.find((p) => presetRange(p, today).from === range.from && presetRange(p, today).to === range.to) ?? null;
}

/* ── Day marks: seven small squares ──────────────────────────────────────── */

/** red = missed or overdue, amber = done late, grey = all on time, outline = no tasks. */
export type MarkState = "bad" | "late" | "ok" | "none";

export interface DayMark {
  date: string;
  state: MarkState;
  /** Ringed. */
  today: boolean;
  /** Something is still open past its late time: the square is hollow, it is not final. */
  open: boolean;
}

export function markStateOf(c: OutcomeCounts): MarkState {
  if (c.total === 0) return "none";
  if (c.overdue > 0 || c.missed > 0) return "bad";
  return c.late_done > 0 ? "late" : "ok";
}

interface DayRow extends OutcomeCounts {
  date: string;
}

/** One mark per day of the window, from the day rows of one store or template. */
export function marksOf(rows: readonly DayRow[], window: DateRange, today: string): DayMark[] {
  const byDay = groupBy(rows, (row) => row.date);
  return eachDay(window).map((date) => {
    const counts = sumCounts(byDay.get(date) ?? []);
    return { date, state: markStateOf(counts), today: date === today, open: counts.overdue > 0 };
  });
}

/** Days that were not on time: red or amber. */
export const behindDays = (marks: readonly DayMark[]): number => marks.filter((m) => m.state === "bad" || m.state === "late").length;

/* ── Rows ────────────────────────────────────────────────────────────────── */

export interface SlipChip {
  key: string;
  label: string;
  n: number;
  tone: "bad" | "warn";
}

/** One row of the Stores, Tasks or People table. */
export interface ReviewRow {
  /** Store number, template id or user id. */
  id: string;
  title: string;
  subtitle: string | null;
  category: TaskCategory | null;
  counts: OutcomeCounts;
  /** The `late_at` of the oldest task still overdue; null when none. */
  oldestOverdueAt: string | null;
  /** Null when the table has no marks (People). */
  days: DayMark[] | null;
  /** Days of the marks that were red or amber. */
  behind: number;
  chips: SlipChip[];
  /** A plain line in place of the chips (People: the stores they worked). */
  note: string | null;
}

function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string): Map<string, T[]> {
  return rows.reduce((groups, row) => {
    const key = keyOf(row);
    groups.set(key, [...(groups.get(key) ?? []), row]);
    return groups;
  }, new Map<string, T[]>());
}

const compareRows = (a: ReviewRow, b: ReviewRow): number => compareWorstFirst(a.counts, b.counts) || a.title.localeCompare(b.title);

/** The older of two timestamps; null counts as "none". */
function older(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return (timeMs(a) ?? Infinity) <= (timeMs(b) ?? Infinity) ? a : b;
}

/** A chip for a group of counts: red with the overdue and missed, else amber with the late ones, else none. */
function chipOf(c: OutcomeCounts, key: string, label: string): SlipChip | null {
  const hard = c.overdue + c.missed;
  const tone = hard > 0 ? "bad" : "warn";
  const n = hard > 0 ? hard : c.late_done;
  return n > 0 ? { key, label, n, tone } : null;
}

const isChip = (chip: SlipChip | null): chip is SlipChip => chip !== null;

const byWeight = (a: SlipChip, b: SlipChip): number =>
  Number(b.tone === "bad") - Number(a.tone === "bad") || b.n - a.n || a.label.localeCompare(b.label);

/** The Stores table: one row per store, worst first. `previous` only supplies the days before the range, for the marks. */
export function storeRows(counts: OversightCounts, previous: OversightCounts | null, range: DateRange, today: string): ReviewRow[] {
  const window = markWindow(range);
  const aroundByStore = groupBy([...counts.by_store_day, ...(previous?.by_store_day ?? [])], (r) => r.store_id);
  const chipsByStore = groupBy(counts.by_store_template, (r) => r.store_id);
  return [...groupBy(counts.by_store_day, (r) => r.store_id).entries()]
    .map(([store, days]): ReviewRow => {
      const marks = marksOf(aroundByStore.get(store) ?? [], window, today);
      const chips = (chipsByStore.get(store) ?? [])
        .map((r) => chipOf(r, String(r.template_id), r.template_name ?? `#${r.template_id}`))
        .filter(isChip)
        .sort(byWeight);
      return {
        id: store,
        title: store,
        subtitle: days[0].store_name ?? null,
        category: null,
        counts: sumCounts(days),
        oldestOverdueAt: days.map((d) => d.oldest_overdue_at).reduce<string | null>(older, null),
        days: marks,
        behind: behindDays(marks),
        chips,
        note: null,
      };
    })
    .sort(compareRows);
}

/** The Tasks table: one row per template, worst first; its chips are the stores where it slips. */
export function templateRows(counts: OversightCounts, previous: OversightCounts | null, range: DateRange, today: string): ReviewRow[] {
  const window = markWindow(range);
  const aroundByTemplate = groupBy([...counts.by_template_day, ...(previous?.by_template_day ?? [])], (r) => String(r.template_id));
  const chipsByTemplate = groupBy(counts.by_store_template, (r) => String(r.template_id));
  return [...groupBy(counts.by_template_day, (r) => String(r.template_id)).entries()]
    .map(([id, days]): ReviewRow => {
      const marks = marksOf(aroundByTemplate.get(id) ?? [], window, today);
      const chips = (chipsByTemplate.get(id) ?? [])
        .map((r) => chipOf(r, r.store_id, r.store_name ?? r.store_id))
        .filter(isChip)
        .sort(byWeight);
      return {
        id,
        title: days[0].template_name ?? `#${days[0].template_id}`,
        subtitle: null,
        category: days[0].category ?? null,
        counts: sumCounts(days),
        oldestOverdueAt: null,
        days: marks,
        behind: behindDays(marks),
        chips,
        note: null,
      };
    })
    .sort(compareRows);
}

/** The People table: who finished what, worst first. */
export function peopleRows(counts: OversightCounts): ReviewRow[] {
  return counts.by_user
    .map(
      (u): ReviewRow => ({
        id: String(u.user_id),
        title: u.name,
        subtitle: null,
        category: null,
        counts: u,
        oldestOverdueAt: null,
        days: null,
        behind: 0,
        chips: [],
        note: u.stores.join(", "),
      }),
    )
    .sort(compareRows);
}

/** Rows with something to review, and the rest ("on track"). */
export function splitRows(rows: readonly ReviewRow[]): { look: ReviewRow[]; onTrack: ReviewRow[] } {
  return { look: rows.filter((r) => needsLook(r.counts)), onTrack: rows.filter((r) => !needsLook(r.counts)) };
}

/** One store of a template view, worst first. */
export interface TemplateStoreRow {
  store: string;
  name: string | null;
  counts: OutcomeCounts;
  previous: OutcomeCounts | null;
}

/** A previous period with no judged tasks gives no delta. */
const comparable = (counts: OutcomeCounts | undefined): OutcomeCounts | null => (counts && counts.total > 0 ? counts : null);

export function templateStores(counts: OversightCounts, previous: OversightCounts | null, templateId: number): TemplateStoreRow[] {
  const before = new Map((previous?.by_store_template ?? []).filter((r) => r.template_id === templateId).map((r) => [r.store_id, r]));
  return counts.by_store_template
    .filter((r) => r.template_id === templateId)
    .map((r) => ({ store: r.store_id, name: r.store_name ?? null, counts: r, previous: comparable(before.get(r.store_id)) }))
    .sort((a, b) => compareWorstFirst(a.counts, b.counts) || a.store.localeCompare(b.store));
}

/* ── Scopes of the sheet ─────────────────────────────────────────────────── */

/** The counts behind a store view: one template over the whole range, or the store as a whole. */
export function storeScopeCounts(counts: OversightCounts, store: string, template: number | null): OutcomeCounts {
  if (template !== null) {
    return sumCounts(counts.by_store_template.filter((r) => r.store_id === store && r.template_id === template));
  }
  return sumCounts(counts.by_store_day.filter((r) => r.store_id === store));
}

/** The marks of one store over the last seven days. */
export function storeMarks(counts: OversightCounts, previous: OversightCounts | null, store: string, range: DateRange, today: string): DayMark[] {
  const rows = [...counts.by_store_day, ...(previous?.by_store_day ?? [])].filter((r) => r.store_id === store);
  return marksOf(rows, markWindow(range), today);
}

/* ── KPIs ────────────────────────────────────────────────────────────────── */

/** A count against what is usual: the previous period's count, scaled to the size of the range. */
export interface Compare {
  value: number;
  usual: number | null;
  /** value - usual; positive = more than usual. */
  delta: number | null;
}

function compareCount(value: number, before: number | null, scale: number): Compare {
  const usual = before === null ? null : Math.round(before * scale);
  return { value, usual, delta: usual === null ? null : value - usual };
}

export interface ReviewKpis {
  onTime: { percent: number | null; before: number | null; points: number | null };
  /** Open and past `late_at`. `delta` compares overdue plus missed, so it is only set while the range is live. */
  overdue: Compare & { stores: number; since: string | null };
  late: Compare & { stores: number };
  missed: Compare & { stores: number };
  /** Days the comparison covers: 7, or the length of a longer range. */
  baselineDays: number;
}

const storesWith = (rows: readonly ReviewRow[], pick: (c: OutcomeCounts) => number): number => rows.filter((r) => pick(r.counts) > 0).length;

export function buildKpis(rows: readonly ReviewRow[], previous: OversightCounts | null, range: DateRange, today: string): ReviewKpis {
  const totals = sumCounts(rows.map((r) => r.counts));
  const before = previous ? sumCounts(previous.by_store_day) : null;
  const base = before && before.total > 0 ? before : null;
  const scale = baselineScale(range);
  const beforePercent = base ? onTimePercent(base) : null;
  const percent = onTimePercent(totals);
  const stuckNow = totals.overdue + totals.missed;
  const live = includesDay(range, today);
  return {
    onTime: { percent, before: beforePercent, points: percent === null || beforePercent === null ? null : percent - beforePercent },
    overdue: {
      ...(live ? compareCount(stuckNow, base ? base.overdue + base.missed : null, scale) : compareCount(totals.overdue, null, scale)),
      value: totals.overdue,
      stores: storesWith(rows, (c) => c.overdue),
      since: rows.map((r) => r.oldestOverdueAt).reduce<string | null>(older, null),
    },
    late: { ...compareCount(totals.late_done, base ? base.late_done : null, scale), stores: storesWith(rows, (c) => c.late_done) },
    missed: { ...compareCount(totals.missed, base ? base.missed : null, scale), stores: storesWith(rows, (c) => c.missed) },
    baselineDays: daysInRange(baselineRange(range)),
  };
}

/* ── The story ───────────────────────────────────────────────────────────── */

/** Overdue and missed are red, done late or waiting amber, nothing of those is clear. */
export type StorySeverity = "overdue" | "missed" | "late" | "clear";

/** The template that slips at the most stores. */
export interface Pattern {
  templateId: number;
  name: string;
  stores: number;
  /** Tasks: overdue ones when `overdue`, else late plus missed. */
  n: number;
  overdue: boolean;
}

const nameOf = (templateId: number, name: string | undefined): string => name ?? `#${templateId}`;

/** The template overdue at the most stores; when nothing is overdue, the one late or missed at the most stores. */
export function acrossStores(counts: OversightCounts): Pattern | null {
  const patterns = [...groupBy(counts.by_store_template, (r) => String(r.template_id)).values()]
    .map((rows): Pattern => {
      const overdueRows = rows.filter((r) => r.overdue > 0);
      const overdue = overdueRows.length > 0;
      const hit = overdue ? overdueRows : rows.filter((r) => r.late_done + r.missed > 0);
      return {
        templateId: rows[0].template_id,
        name: nameOf(rows[0].template_id, rows[0].template_name),
        stores: hit.length,
        n: hit.reduce((sum, r) => sum + (overdue ? r.overdue : r.late_done + r.missed), 0),
        overdue,
      };
    })
    .filter((p) => p.stores > 0)
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.stores - a.stores || b.n - a.n || a.name.localeCompare(b.name));
  return patterns[0] ?? null;
}

export interface ReviewStory {
  severity: StorySeverity;
  /** Stores with something to review. */
  needLook: number;
  stores: number;
  totals: OutcomeCounts;
  /** The worst store, unless the story is clear. */
  worst: ReviewRow | null;
  pattern: Pattern | null;
  /** On time against the baseline; null with nothing judged. */
  trend: ReviewKpis["onTime"] | null;
}

/** "All stores on time" needs overdue, done late, missed and waiting all at 0. */
export function severityOf(totals: OutcomeCounts): StorySeverity {
  if (totals.overdue > 0) return "overdue";
  if (totals.missed > 0) return "missed";
  return totals.late_done > 0 || totals.waiting > 0 ? "late" : "clear";
}

/** @param rows the Stores table rows (all of them), worst first. */
export function buildStory(rows: readonly ReviewRow[], counts: OversightCounts, kpis: ReviewKpis): ReviewStory {
  const totals = sumCounts(rows.map((r) => r.counts));
  const severity = severityOf(totals);
  const first = rows[0];
  return {
    severity,
    needLook: rows.filter((r) => needsLook(r.counts)).length,
    stores: rows.length,
    totals,
    worst: severity !== "clear" && first && needsLook(first.counts) ? first : null,
    pattern: severity === "clear" ? null : acrossStores(counts),
    trend: severity === "clear" || kpis.onTime.percent === null ? null : kpis.onTime,
  };
}

/* ── Task rows of the sheet ──────────────────────────────────────────────── */

export type RowOutcome = "overdue" | "missed" | "late" | "onTime" | "skipped" | "rejected" | "waiting" | "other";

type TaskTimes = Pick<OversightTask, "status" | "was_late" | "late_at" | "due_at">;

/** Open and past its late time as of `asOfMs`. */
function pastLate(task: Pick<OversightTask, "late_at" | "due_at">, asOfMs: number): boolean {
  const limit = timeMs(task.late_at ?? task.due_at);
  return limit !== null && limit <= asOfMs;
}

/** What a listed task came to; an open task past its late time is overdue. */
export function taskOutcome(task: TaskTimes, asOfMs: number): RowOutcome {
  if (task.status === "done") return task.was_late ? "late" : "onTime";
  if (task.status === "open") return pastLate(task, asOfMs) ? "overdue" : "other";
  const byStatus: Partial<Record<OversightTask["status"], RowOutcome>> = {
    missed: "missed",
    skipped: "skipped",
    rejected: "rejected",
    waiting_approval: "waiting",
  };
  return byStatus[task.status] ?? "other";
}

/** Whole minutes an open task has been past its late time. */
export function overdueMinutes(task: Pick<OversightTask, "late_at" | "due_at">, asOfMs: number): number {
  const limit = timeMs(task.late_at ?? task.due_at);
  return limit === null ? 0 : Math.max(0, Math.floor((asOfMs - limit) / MS_PER_MINUTE));
}

/** Whole minutes a finished task ran past its late time; 0 when it was not late. */
export function lateMinutes(task: Pick<OversightTask, "completed_at" | "late_at" | "due_at">): number {
  const done = timeMs(task.completed_at);
  const limit = timeMs(task.late_at ?? task.due_at);
  return done === null || limit === null ? 0 : Math.max(0, Math.floor((done - limit) / MS_PER_MINUTE));
}

export interface DayGroup<T> {
  date: string;
  items: T[];
}

/** Newest day first, tasks of a day in the order given. */
export function groupByDay<T extends { business_date: string }>(items: readonly T[]): DayGroup<T>[] {
  return [...groupBy(items, (item) => item.business_date).entries()]
    .map(([date, group]) => ({ date, items: group }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/* ── The store view: one group per template ──────────────────────────────── */

export interface TaskGroup {
  templateId: number;
  name: string;
  category: TaskCategory;
  /** The tasks of the range that need a look, worst first. */
  members: OversightTask[];
  /** Counts of the members by outcome. */
  tally: Partial<Record<RowOutcome, number>>;
  /** The first and last due time of the members, when they all fall on one day and differ. */
  dueSpan: { from: string; to: string } | null;
  /** The template's last seven days at this store. */
  days: DayMark[];
  /** Red or amber days among the days before today, and how many those are. */
  slipDays: number;
  pastDays: number;
}

const tallyOf = (tasks: readonly OversightTask[], asOfMs: number): Partial<Record<RowOutcome, number>> =>
  tasks.reduce<Partial<Record<RowOutcome, number>>>((tally, task) => {
    const outcome = taskOutcome(task, asOfMs);
    return { ...tally, [outcome]: (tally[outcome] ?? 0) + 1 };
  }, {});

/** Overdue first, oldest late time first, then missed, late, the rest. */
const MEMBER_ORDER: readonly RowOutcome[] = ["overdue", "missed", "late", "waiting", "rejected", "skipped", "other", "onTime"];
const memberRank = (outcome: RowOutcome): number => MEMBER_ORDER.indexOf(outcome);

function compareMembers(asOfMs: number) {
  return (a: OversightTask, b: OversightTask): number => {
    const rank = memberRank(taskOutcome(a, asOfMs)) - memberRank(taskOutcome(b, asOfMs));
    return rank || (timeMs(a.late_at ?? a.due_at) ?? 0) - (timeMs(b.late_at ?? b.due_at) ?? 0);
  };
}

function markOfTasks(tasks: readonly OversightTask[], asOfMs: number): Pick<DayMark, "state" | "open"> {
  const outcomes = tasks.map((t) => taskOutcome(t, asOfMs));
  const open = outcomes.includes("overdue");
  if (open || outcomes.includes("missed")) return { state: "bad", open };
  return { state: outcomes.includes("late") ? "late" : "ok", open };
}

function dueSpanOf(members: readonly OversightTask[]): TaskGroup["dueSpan"] {
  const sameDay = new Set(members.map((m) => m.business_date)).size === 1;
  const times = members.map((m) => m.due_at).sort((a, b) => (timeMs(a) ?? 0) - (timeMs(b) ?? 0));
  const [from, to] = [times[0], times.at(-1)];
  return sameDay && members.length > 1 && from && to && from !== to ? { from, to } : null;
}

/**
 * Groups the tasks that need a look by template. `tasks` span at least the last seven days
 * (for the marks); the members are only those inside `range`. Worst group first.
 */
export function groupTasks(tasks: readonly OversightTask[], range: DateRange, asOfMs: number, today: string): TaskGroup[] {
  const window = markWindow(range);
  const days = eachDay(window);
  return [...groupBy(tasks, (t) => String(t.template.id)).values()]
    .map((all): TaskGroup | null => {
      const members = all.filter((t) => includesDay(range, t.business_date)).sort(compareMembers(asOfMs));
      if (members.length === 0) return null;
      const marks = days.map((date): DayMark => ({ date, today: date === today, ...markOfTasks(all.filter((t) => t.business_date === date), asOfMs) }));
      const past = marks.filter((m) => !m.today);
      return {
        templateId: all[0].template.id,
        name: all[0].template.name,
        category: all[0].template.category,
        members,
        tally: tallyOf(members, asOfMs),
        dueSpan: dueSpanOf(members),
        days: marks,
        slipDays: behindDays(past),
        pastDays: past.length,
      };
    })
    .filter((g): g is TaskGroup => g !== null)
    .sort(
      (a, b) =>
        (b.tally.overdue ?? 0) - (a.tally.overdue ?? 0) ||
        (b.tally.missed ?? 0) - (a.tally.missed ?? 0) ||
        (b.tally.late ?? 0) - (a.tally.late ?? 0) ||
        b.members.length - a.members.length ||
        a.name.localeCompare(b.name),
    );
}

/** Template choices seen in a counts answer, by id. */
export interface TemplateChoice {
  id: number;
  name: string;
}

export function templatesOf(counts: OversightCounts): TemplateChoice[] {
  const seen = [...counts.by_template_day, ...counts.by_store_template].map((r) => ({ id: r.template_id, name: r.template_name ?? `#${r.template_id}` }));
  return [...new Map(seen.map((t) => [t.id, t])).values()];
}

/* ── The views of the sheet ──────────────────────────────────────────────── */

export type ReviewView =
  | { kind: "store"; store: string; name: string | null; template: number | null }
  | { kind: "template"; templateId: number; name: string }
  | { kind: "person"; userId: number; name: string }
  | { kind: "task"; store: string; id: number; name: string };
