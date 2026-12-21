import type { DisplayStatus, TaskCategory, TaskInstance, TaskStatus } from "@/types/perfect-day.types";
import { cleaningStatus, toCleaningEntry, type CleaningDay } from "./cleaning";
import { MS_PER_MINUTE, NEXT_HOUR_MINUTES, REPORT_SOURCE_TYPE } from "./constants";
import { minutesSince, minutesUntil, shortName } from "./row-facts";
import { displayStatus, timeMs } from "./status";
import { clockTime } from "./when";
import { taskName } from "./task-name";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The story of a day, told from the day's TaskInstance list alone: the      */
/*  areas, "Right now", the bar, who did what and what was                    */
/*  reported. Pure functions; the words live in i18n (`perfectDay.overview`,  */
/*  `perfectDay.log`), so everything here is structured data.                 */
/* ────────────────────────────────────────────────────────────────────────── */

/** One person's tick strip: the latest this many ticks. */
export const MAX_TICKS = 10;
/** One person's line of last actions: this many. */
export const LAST_ACTIONS = 3;
/** The area that holds at least this share of the late tasks is "mostly" the problem. */
const MOSTLY_SHARE = 0.5;
/** Reads as "no time at all" when sorting; finite so that two of them compare equal. */
const NO_TIME = Number.MAX_SAFE_INTEGER;
/** Names are told apart by whitespace. */
const NAME_SEPARATOR = " ";

/** The order areas tie-break in, when nothing else tells them apart. */
export const AREA_ORDER: readonly TaskCategory[] = ["cash", "people", "scheduling", "store", "inventory", "ordering", "cleaning", "reporting"];

/* ── Buckets: the six parts of the day bar ─────────────────────────────── */

/** Done · late · due · skipped or rejected · to approve · to come. */
export type Bucket = "done" | "late" | "due" | "stopped" | "approve" | "toCome";
export const BUCKET_ORDER: readonly Bucket[] = ["done", "late", "due", "stopped", "approve", "toCome"];
export type BucketCounts = Record<Bucket, number>;

/** Cancelled tasks are not part of the day. */
const BUCKET_OF: Record<DisplayStatus, Bucket | null> = {
  upcoming: "toCome",
  open: "toCome",
  soon: "toCome",
  due: "due",
  late: "late",
  done: "done",
  skipped: "stopped",
  missed: "stopped",
  rejected: "stopped",
  waiting_approval: "approve",
  cancelled: null,
};

const emptyCounts = (): BucketCounts => ({ done: 0, late: 0, due: 0, stopped: 0, approve: 0, toCome: 0 });

interface Classified {
  task: TaskInstance;
  status: DisplayStatus;
  bucket: Bucket;
}

/** The tasks of the day (cancelled ones left out), each with its status refined by the clock. */
function classify(tasks: readonly TaskInstance[], nowMs: number): Classified[] {
  return tasks.flatMap((task) => {
    const status = displayStatus(task, nowMs);
    const bucket = BUCKET_OF[status];
    return bucket ? [{ task, status, bucket }] : [];
  });
}

/** What the bar and the areas need of one piece of work, a Data task or an AuditApp cleaning task. */
interface AreaItem {
  category: TaskCategory;
  bucket: Bucket;
  dueMs: number;
}

const countBuckets = (items: readonly { bucket: Bucket }[]): BucketCounts =>
  items.reduce<BucketCounts>((counts, item) => ({ ...counts, [item.bucket]: counts[item.bucket] + 1 }), emptyCounts());

const dueMs = (task: TaskInstance): number => timeMs(task.due_at) ?? NO_TIME;
const byDue = (a: Classified, b: Classified): number => dueMs(a.task) - dueMs(b.task) || a.task.id - b.task.id;
const clockOfMs = (ms: number): string => clockTime(new Date(ms).toISOString());

/* ── Areas ─────────────────────────────────────────────────────────────── */

export type AreaReason =
  | { kind: "late"; late: number; due: number }
  | { kind: "due"; due: number }
  | { kind: "stopped"; count: number }
  | { kind: "approve"; count: number }
  | { kind: "from"; time: string }
  | { kind: "done" };

export interface AreaStory {
  category: TaskCategory;
  counts: BucketCounts;
  total: number;
  done: number;
  reason: AreaReason;
  /** When the next task of the area is due, for sorting. */
  nextDueMs: number;
}

/** What an area says about itself, the worst first: late, due, skipped, to approve, from when, done. */
function reasonOf(counts: BucketCounts, nextDueMs: number): AreaReason {
  const reasons: Array<[boolean, AreaReason]> = [
    [counts.late > 0, { kind: "late", late: counts.late, due: counts.due }],
    [counts.due > 0, { kind: "due", due: counts.due }],
    [counts.stopped > 0, { kind: "stopped", count: counts.stopped }],
    [counts.approve > 0, { kind: "approve", count: counts.approve }],
    [counts.toCome > 0, { kind: "from", time: nextDueMs === NO_TIME ? "" : clockOfMs(nextDueMs) }],
  ];
  return reasons.find(([applies]) => applies)?.[1] ?? { kind: "done" };
}

function areaOf(category: TaskCategory, items: readonly AreaItem[]): AreaStory {
  const counts = countBuckets(items);
  const toCome = items.filter((item) => item.bucket === "toCome");
  const nextDueMs = toCome.length > 0 ? Math.min(...toCome.map((item) => item.dueMs)) : NO_TIME;
  return { category, counts, total: items.length, done: counts.done, reason: reasonOf(counts, nextDueMs), nextDueMs };
}

/** Lower sorts first: most late, most due, most skipped, then the ones with work left, then the soonest next. */
const areaKey = (area: AreaStory): number[] => [
  -area.counts.late,
  -area.counts.due,
  -area.counts.stopped,
  area.reason.kind === "done" ? 1 : 0,
  area.nextDueMs,
  AREA_ORDER.indexOf(area.category),
];
const compareKeys = (a: number[], b: number[]): number => a.map((value, index) => value - (b[index] ?? 0)).find((diff) => diff !== 0) ?? 0;

/** One entry per area that has tasks today, the furthest behind first. */
function buildAreas(items: readonly AreaItem[]): AreaStory[] {
  return AREA_ORDER.flatMap((category) => {
    const own = items.filter((item) => item.category === category);
    return own.length > 0 ? [areaOf(category, own)] : [];
  }).sort((a, b) => compareKeys(areaKey(a), areaKey(b)));
}

/* ── Right now ─────────────────────────────────────────────────────────── */

export type Headline =
  | { kind: "late"; late: number; area: TaskCategory | null }
  | { kind: "onTrack" }
  | { kind: "allDone" }
  | { kind: "empty" };

/** The one main action: the oldest late task, else the next one to do. */
export type ActionTarget =
  | { kind: "late"; task: TaskInstance; minutes: number }
  | { kind: "due"; task: TaskInstance; minutes: number }
  | { kind: "next"; task: TaskInstance; minutes: number };

export interface DayWhy {
  /** The furthest-behind area: "5 of 8 late". */
  behind: { category: TaskCategory; late: number; total: number } | null;
  /** The oldest late task and how long it has been late. */
  oldest: { task: TaskInstance; minutes: number } | null;
  /** "HH:MM" of the last task finished, or null. */
  lastFinished: string | null;
  /** Tasks that come due within the next hour. */
  nextHour: number;
  /** The task to do next (nothing late). */
  next: ActionTarget | null;
  /** All done: how many were finished late, and how many reports were filed. */
  doneLate: number;
  reports: number;
}

export interface DayStory {
  counts: BucketCounts;
  total: number;
  done: number;
  /** Open work left: late, due and to come. */
  remaining: number;
  areas: AreaStory[];
  headline: Headline;
  why: DayWhy;
  target: ActionTarget | null;
}

const lateMs = (task: TaskInstance): number => timeMs(task.late_at) ?? NO_TIME;
const byLateSince = (a: Classified, b: Classified): number => lateMs(a.task) - lateMs(b.task) || byDue(a, b);

/** Late = open and now ≥ late_at; its age counts from `late_at`. */
function oldestLate(items: readonly Classified[], nowMs: number): { task: TaskInstance; minutes: number } | null {
  const first = items.filter((item) => item.bucket === "late").sort(byLateSince)[0];
  return first ? { task: first.task, minutes: minutesSince(lateMs(first.task), nowMs) } : null;
}

/** The task to do next: due now first, else the soonest coming one. A due task counts "ago", a coming one "in". */
function nextTask(items: readonly Classified[], nowMs: number): ActionTarget | null {
  const first = items.filter((item) => item.bucket === "due" || item.bucket === "toCome").sort(byDue)[0];
  if (!first) return null;
  const due = dueMs(first.task);
  return first.bucket === "due"
    ? { kind: "due", task: first.task, minutes: minutesSince(due, nowMs) }
    : { kind: "next", task: first.task, minutes: minutesUntil(due, nowMs) };
}

const finishedMs = (task: TaskInstance): number => timeMs(task.completed_at) ?? 0;

/** The furthest-behind area: the one with the most late tasks (then the larger share of its own). */
function furthestBehind(areas: readonly AreaStory[]): DayWhy["behind"] {
  const worst = areas
    .filter((area) => area.counts.late > 0)
    .sort((a, b) => b.counts.late - a.counts.late || b.counts.late / b.total - a.counts.late / a.total)[0];
  return worst ? { category: worst.category, late: worst.counts.late, total: worst.total } : null;
}

function headlineOf(counts: BucketCounts, total: number, areas: readonly AreaStory[]): Headline {
  if (total === 0) return { kind: "empty" };
  if (counts.late > 0) {
    const worst = furthestBehind(areas);
    const mostly = !!worst && worst.late / counts.late >= MOSTLY_SHARE && counts.late > 1;
    return { kind: "late", late: counts.late, area: mostly ? worst.category : null };
  }
  const open = counts.due + counts.toCome;
  return open === 0 ? { kind: "allDone" } : { kind: "onTrack" };
}

/** How many tasks come due within the next hour. */
function nextHourCount(items: readonly Classified[], nowMs: number): number {
  const limit = nowMs + NEXT_HOUR_MINUTES * MS_PER_MINUTE;
  return items.filter((item) => item.bucket === "toCome" && dueMs(item.task) <= limit).length;
}

/** Everything the day card and the panel card say, from the day's tasks. */
const areaItemOf = (item: Classified): AreaItem => ({ category: item.task.template.category, bucket: item.bucket, dueMs: dueMs(item.task) });

/** The AuditApp cleaning walk counts in the bar and the Cleaning area like any task, so the numbers match the list. */
function cleaningItems(cleaning: CleaningDay | undefined, nowMs: number): AreaItem[] {
  if (!cleaning) return [];
  return cleaning.items.flatMap((item) => {
    const entry = toCleaningEntry(item, cleaning.date);
    const bucket = BUCKET_OF[cleaningStatus(entry, nowMs)];
    return bucket ? [{ category: "cleaning" as const, bucket, dueMs: timeMs(entry.dueAt) ?? NO_TIME }] : [];
  });
}

export function buildDayStory(tasks: readonly TaskInstance[], nowMs: number, cleaning?: CleaningDay): DayStory {
  const items = classify(tasks, nowMs);
  const all = [...items.map(areaItemOf), ...cleaningItems(cleaning, nowMs)];
  const counts = countBuckets(all);
  const areas = buildAreas(all);
  const late = oldestLate(items, nowMs);
  const next = nextTask(items, nowMs);
  const finished = items.filter((item) => item.bucket === "done").sort((a, b) => finishedMs(b.task) - finishedMs(a.task))[0];
  const total = all.length;
  return {
    counts,
    total,
    done: counts.done,
    remaining: counts.late + counts.due + counts.toCome,
    areas,
    headline: headlineOf(counts, total, areas),
    why: {
      behind: furthestBehind(areas),
      oldest: late,
      lastFinished: finished?.task.completed_at ? clockTime(finished.task.completed_at) : null,
      nextHour: nextHourCount(items, nowMs),
      next,
      doneLate: items.filter((item) => item.bucket === "done" && item.task.was_late).length,
      reports: items.filter((item) => item.task.source_type === REPORT_SOURCE_TYPE).length,
    },
    target: late ? { kind: "late", task: late.task, minutes: late.minutes } : next,
  };
}

/* ── Names ─────────────────────────────────────────────────────────────── */

const wordsOf = (name: string): string[] => name.split(NAME_SEPARATOR).filter(Boolean);

/** "Confirm the employee is coming · Elena Lopez": the template's name, then who it is about. */
export const taskLabel = (task: TaskInstance): string => [taskName(task), task.subject_name].filter(Boolean).join(" · ");

/** "AP": the first letter of the first and the last word, whatever the script. */
export function initialsOf(name: string): string {
  const words = wordsOf(name);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words.slice(0, 1);
  return picked
    .map((word) => [...(word ?? "")][0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

/* ── Reported today ────────────────────────────────────────────────────── */

export type ReportState =
  | { kind: "waiting"; roles: string[] }
  | { kind: "done" }
  | { kind: "rejected"; by: string | null; reason: string | null }
  | { kind: "open" };

export interface ReportedItem {
  task: TaskInstance;
  state: ReportState;
  /** "HH:MM" it was filed. */
  time: string;
  atMs: number;
}

function reportState(task: TaskInstance): ReportState {
  const { approval } = task;
  const byStatus: Record<TaskStatus, ReportState> = {
    waiting_approval: { kind: "waiting", roles: approval?.role_names ?? [] },
    rejected: { kind: "rejected", by: approval?.decided_by?.name ?? null, reason: approval?.reason ?? null },
    done: { kind: "done" },
    open: { kind: "open" },
    skipped: { kind: "open" },
    missed: { kind: "open" },
    cancelled: { kind: "open" },
  };
  return byStatus[task.status];
}

/** Today's reports, newest first; one that was cancelled as a mistake is left out. */
export function reportedToday(tasks: readonly TaskInstance[]): ReportedItem[] {
  return tasks
    .filter((task) => task.source_type === REPORT_SOURCE_TYPE && task.status !== "cancelled")
    .map((task): ReportedItem => ({ task, state: reportState(task), time: clockTime(task.appears_at), atMs: timeMs(task.appears_at) ?? 0 }))
    .sort((a, b) => b.atMs - a.atMs || b.task.id - a.task.id);
}

/* ── Who did what ──────────────────────────────────────────────────────── */

export type ActionKind = "done" | "report" | "skipped" | "rejected" | "approved" | "step";
export type TickKind = "done" | "late" | "other";

export interface PersonAction {
  kind: ActionKind;
  taskName: string;
  /** "HH:MM". */
  time: string;
  atMs: number;
  /** Whole minutes a finished task was late by; null when it was on time. */
  lateMinutes: number | null;
  /** Which step, for a step answer. */
  step: number | null;
}

export interface Person {
  id: number;
  name: string;
  short: string;
  initials: string;
  done: number;
  doneLate: number;
  reports: number;
  skipped: number;
  rejected: number;
  approved: number;
  /** Steps answered on tasks somebody else finished or that are still open. */
  steps: number;
  /** Newest first. */
  actions: PersonAction[];
  /** Oldest first, the latest MAX_TICKS. */
  ticks: TickKind[];
}

export interface WhoDidWhat {
  people: Person[];
  /** Late tasks nobody has answered a step of, and all the late tasks. */
  untouched: number;
  late: number;
}

interface NamedEvent {
  user: { id: number; name: string };
  action: PersonAction;
}

const TICK_OF: Record<ActionKind, (action: PersonAction) => TickKind | null> = {
  done: (action) => (action.lateMinutes === null ? "done" : "late"),
  skipped: () => "other",
  rejected: () => "other",
  report: () => null,
  approved: () => null,
  step: () => null,
};

/** How long after its due time a late task was finished; null when it was on time. */
const lateMinutesOf = (task: TaskInstance): number | null => {
  const due = timeMs(task.due_at);
  const finished = timeMs(task.completed_at);
  if (!task.was_late || due === null || finished === null) return null;
  return minutesSince(due, finished);
};

const eventOf = (
  user: { id: number; name: string },
  kind: ActionKind,
  task: TaskInstance,
  atMs: number | null,
  extra: Partial<Pick<PersonAction, "lateMinutes" | "step">> = {},
): NamedEvent => ({
  user,
  action: {
    kind,
    taskName: taskName(task),
    time: atMs === null ? "" : clockOfMs(atMs),
    atMs: atMs ?? 0,
    lateMinutes: extra.lateMinutes ?? null,
    step: extra.step ?? null,
  },
});

/** Every named action of the day: who finished, filed, skipped, decided or answered a step. */
function eventsOf(task: TaskInstance): NamedEvent[] {
  const isReport = task.source_type === REPORT_SOURCE_TYPE;
  const finisher = task.completed_by;
  const filer = task.created_by;
  const finishedSelf = isReport && !!finisher && finisher.id === filer?.id;
  const finished = timeMs(task.completed_at);
  const approval = task.approval;
  const decided = approval?.decided_by ?? null;
  const decidedAt = timeMs(approval?.decided_at);
  const finishedStatuses: TaskStatus[] = ["done", "waiting_approval", "rejected"];
  const ordered = [...(task.steps ?? [])].sort((a, b) => a.position - b.position);
  const answers = ordered.flatMap((step, index) => {
    const user = step.result?.user;
    return user && user.id !== finisher?.id ? [eventOf(user, "step", task, timeMs(step.result?.updated_at), { step: index + 1 })] : [];
  });
  const named = [
    finisher && !finishedSelf && finishedStatuses.includes(task.status)
      ? eventOf(finisher, "done", task, finished, { lateMinutes: lateMinutesOf(task) })
      : null,
    filer && isReport ? eventOf(filer, "report", task, timeMs(task.appears_at)) : null,
    task.skipped_by && task.status === "skipped" ? eventOf(task.skipped_by, "skipped", task, finished ?? timeMs(task.due_at)) : null,
    decided && approval?.status === "rejected" ? eventOf(decided, "rejected", task, decidedAt) : null,
    decided && approval?.status === "approved" ? eventOf(decided, "approved", task, decidedAt) : null,
  ];
  return [...named.filter((event): event is NamedEvent => event !== null), ...answers];
}

function personOf(id: number, events: readonly NamedEvent[]): Person {
  const name = events[0]?.user.name ?? "";
  const actions = events.map((event) => event.action).sort((a, b) => b.atMs - a.atMs);
  const countOf = (kind: ActionKind): number => actions.filter((action) => action.kind === kind).length;
  const ticks = [...actions]
    .reverse()
    .flatMap((action) => {
      const tick = TICK_OF[action.kind](action);
      return tick ? [tick] : [];
    })
    .slice(-MAX_TICKS);
  return {
    id,
    name,
    short: shortName(name),
    initials: initialsOf(name),
    done: countOf("done"),
    doneLate: actions.filter((action) => action.kind === "done" && action.lateMinutes !== null).length,
    reports: countOf("report"),
    skipped: countOf("skipped"),
    rejected: countOf("rejected"),
    approved: countOf("approved"),
    steps: countOf("step"),
    actions,
    ticks,
  };
}

/** How much a person did: finished, filed, skipped and decided count; a step answer counts for less. */
const activityOf = (person: Person): number => person.done + person.reports + person.skipped + person.rejected + person.approved;

/** True when no step of the task has an answer: nobody has touched it. */
const untouchedTask = (task: TaskInstance): boolean => !(task.steps ?? []).some((step) => step.result !== null);

/** People most active first, with counts and last actions; plus how many late tasks nobody has touched. */
export function whoDidWhat(tasks: readonly TaskInstance[], nowMs: number): WhoDidWhat {
  const events = tasks.flatMap(eventsOf);
  const byUser = events.reduce<Map<number, NamedEvent[]>>((groups, event) => {
    groups.set(event.user.id, [...(groups.get(event.user.id) ?? []), event]);
    return groups;
  }, new Map());
  const people = [...byUser.entries()]
    .map(([id, own]) => personOf(id, own))
    .sort((a, b) => activityOf(b) - activityOf(a) || b.steps - a.steps || a.name.localeCompare(b.name));
  const late = classify(tasks, nowMs).filter((item) => item.bucket === "late");
  return { people, untouched: late.filter((item) => untouchedTask(item.task)).length, late: late.length };
}
