import type { TaskCategory } from "@/types/perfect-day.types";
import { BUNDLE_MIN_MEMBERS, GROUP_ROW_LIMIT, MS_PER_MINUTE, NEXT_HOUR_MINUTES } from "./constants";
import { minutesSince, lateSinceMs } from "./row-facts";
import { dueKey, sortByDue, sortNewestFirst, type GroupedTask } from "./sort";
import { isFinished, timeMs } from "./status";
import { isLeftTask, taskName } from "./task-name";
import { clockTime } from "./when";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The list's groups, in order: To approve · Late · Exceptions · Due now ·   */
/*  Next hour · Later today · Done. Pure: rows in, group views out; the words are made by */
/*  the components so they stay in i18n.                                      */
/* ────────────────────────────────────────────────────────────────────────── */

/** The groups built from the day's rows (To approve comes from the approvals source). */
export type GroupKey = "late" | "exceptions" | "due" | "next" | "later" | "done";
export type BoardGroupKey = "approve" | GroupKey;

export const GROUP_ORDER: readonly GroupKey[] = ["late", "exceptions", "due", "next", "later", "done"];

const NEXT_HOUR_MS = NEXT_HOUR_MINUTES * MS_PER_MINUTE;
/** Groups where rows of one template fold into bundles: the ones still to do. */
const BUNDLED: readonly BoardGroupKey[] = ["late", "due", "next", "later"];
/** An hour divider reads "14:00". */
const HOUR_DIGITS = 2;
const INF = Number.POSITIVE_INFINITY;

/** Late: open past its late time. Due now: open, due, not late yet. Next hour: due within 60 minutes. Later today: the rest still to come. Done: everything finished. */
export function groupOf(item: GroupedTask, nowMs: number): GroupKey {
  if (isFinished(item.status)) return "done";
  // An open "Resolve the exception" task waits in Exceptions until it is resolved, however overdue.
  if (item.kind === "task" && item.task.exception) return "exceptions";
  if (item.status === "late") return "late";
  if (item.status === "due") return "due";
  return dueKey(item) - nowMs <= NEXT_HOUR_MS ? "next" : "later";
}

/** One row. */
export interface ItemEntry {
  kind: "item";
  key: string;
  item: GroupedTask;
}

/** 3 or more rows of one template in one group (in Later today: in one hour). The members are in list order. */
export interface BundleEntry {
  kind: "bundle";
  key: string;
  members: GroupedTask[];
}

/** "14:00 · 3 tasks" inside Later today. An empty `time` is the rows with no due time. */
export interface HourEntry {
  kind: "hour";
  key: string;
  time: string;
  tasks: number;
}

export type RowEntry = ItemEntry | BundleEntry;
export type GroupEntry = RowEntry | HourEntry;

/** The line under a group's name, as data. */
export type GroupMeta =
  | { kind: "waiting" }
  | { kind: "stays" }
  | { kind: "oldest"; minutes: number }
  | { kind: "since"; time: string }
  | { kind: "until"; time: string }
  | { kind: "done"; done: number; waiting: number; skipped: number; missed: number; rejected: number; cancelled: number };

export interface GroupView {
  key: BoardGroupKey;
  /** Tasks in the group (a bundle counts all its members). */
  count: number;
  meta: GroupMeta | null;
  entries: GroupEntry[];
}

const templateKeyOf = (item: GroupedTask): string => (item.kind === "task" ? `t${item.task.template.id}` : "cleaning");

const hourOfMs = (ms: number): string => (Number.isFinite(ms) ? `${String(new Date(ms).getHours()).padStart(HOUR_DIGITS, "0")}:00` : "");

const clockOfMs = (ms: number): string => clockTime(new Date(ms).toISOString());

/** The key rows share to fold together, or null when the group never bundles. */
function bundleKeyOf(item: GroupedTask, key: BoardGroupKey): string | null {
  if (!BUNDLED.includes(key)) return null;
  // A task someone left is its own thing (its own title): it never folds with others left the same way.
  if (item.kind === "task" && isLeftTask(item.task)) return null;
  return key === "later" ? `${templateKeyOf(item)}|${hourOfMs(dueKey(item))}` : templateKeyOf(item);
}

/** Rows in order, with 3 or more of one template folded into a bundle where its first row is. */
function foldBundles(sorted: GroupedTask[], key: BoardGroupKey): RowEntry[] {
  const buckets = sorted.reduce((map, item) => {
    const bundleKey = bundleKeyOf(item, key);
    if (bundleKey) map.set(bundleKey, [...(map.get(bundleKey) ?? []), item]);
    return map;
  }, new Map<string, GroupedTask[]>());
  const placed = new Set<string>();
  return sorted.flatMap((item): RowEntry[] => {
    const bundleKey = bundleKeyOf(item, key);
    const members = bundleKey ? buckets.get(bundleKey) : undefined;
    if (!bundleKey || !members || members.length < BUNDLE_MIN_MEMBERS) return [{ kind: "item", key: `i${item.id}`, item }];
    if (placed.has(bundleKey)) return [];
    placed.add(bundleKey);
    return [{ kind: "bundle", key: `b${key}|${bundleKey}`, members }];
  });
}

const firstOf = (entry: RowEntry): GroupedTask => (entry.kind === "item" ? entry.item : entry.members[0]);
const tasksIn = (entry: RowEntry): number => (entry.kind === "item" ? 1 : entry.members.length);

/** Later today: a divider before each hour's rows. */
function withHourDividers(rows: RowEntry[]): GroupEntry[] {
  const hourOf = (entry: RowEntry): string => hourOfMs(dueKey(firstOf(entry)));
  const totals = rows.reduce((map, entry) => map.set(hourOf(entry), (map.get(hourOf(entry)) ?? 0) + tasksIn(entry)), new Map<string, number>());
  return rows.flatMap((entry, index): GroupEntry[] => {
    const hour = hourOf(entry);
    if (index > 0 && hourOf(rows[index - 1]) === hour) return [entry];
    return [{ kind: "hour", key: `h${hour}`, time: hour, tasks: totals.get(hour) ?? 0 }, entry];
  });
}

/** When a row turned late (ms): its late time, a cleaning task's due time. */
function lateStartOf(item: GroupedTask): number | null {
  if (item.kind === "task") return lateSinceMs(item.task);
  return timeMs(item.entry.dueAt);
}

function metaOf(key: BoardGroupKey, items: GroupedTask[], nowMs: number): GroupMeta | null {
  const dues = items.map(dueKey).filter(Number.isFinite);
  const countOf = (...statuses: string[]): number => items.filter((item) => statuses.includes(item.status)).length;
  const byKey: Record<BoardGroupKey, () => GroupMeta | null> = {
    approve: () => ({ kind: "waiting" }),
    exceptions: () => ({ kind: "stays" }),
    late: () => {
      const starts = items.map(lateStartOf).filter((ms): ms is number => ms !== null);
      return starts.length ? { kind: "oldest", minutes: minutesSince(Math.min(...starts), nowMs) } : null;
    },
    due: () => (dues.length ? { kind: "since", time: clockOfMs(Math.min(...dues)) } : null),
    next: () => ({ kind: "until", time: clockOfMs(nowMs + NEXT_HOUR_MS) }),
    later: () => (dues.length ? { kind: "until", time: clockOfMs(Math.max(...dues)) } : null),
    done: () => ({
      kind: "done",
      done: countOf("done"),
      waiting: countOf("waiting_approval"),
      skipped: countOf("skipped"),
      missed: countOf("missed"),
      rejected: countOf("rejected"),
      cancelled: countOf("cancelled"),
    }),
  };
  return byKey[key]();
}

function viewOf(key: BoardGroupKey, items: GroupedTask[], nowMs: number): GroupView {
  const sorted = key === "done" ? sortNewestFirst(items) : sortByDue(items);
  const rows = foldBundles(sorted, key);
  return { key, count: items.length, meta: metaOf(key, items, nowMs), entries: key === "later" ? withHourDividers(rows) : rows };
}

/**
 * The list's groups in order, empty ones left out. `approvals` are the reports waiting for the
 * caller's OK (already oldest first); the caller leaves them out of `items` so they do not show twice.
 */
export function buildGroups(items: GroupedTask[], approvals: GroupedTask[], nowMs: number): GroupView[] {
  const approve: GroupView[] = approvals.length
    ? [{ key: "approve", count: approvals.length, meta: { kind: "waiting" }, entries: approvals.map((item): ItemEntry => ({ kind: "item", key: `i${item.id}`, item })) }]
    : [];
  const groups = GROUP_ORDER.map((key) => viewOf(key, items.filter((item) => groupOf(item, nowMs) === key), nowMs)).filter((view) => view.count > 0);
  return [...approve, ...groups];
}

/** Whether an entry is, or holds, the row with this id. */
export const entryHolds = (entry: GroupEntry, id: number | null): boolean => {
  if (id === null || entry.kind === "hour") return false;
  return entry.kind === "item" ? entry.item.id === id : entry.members.some((member) => member.id === id);
};

/** The first `limit` rows (a bundle is one row), with the hour dividers that still lead a shown row. */
export function visibleEntries(entries: GroupEntry[], limit: number): GroupEntry[] {
  const cut = entries.reduce(
    (acc, entry) => {
      if (entry.kind === "hour") return { ...acc, kept: [...acc.kept, entry] };
      if (acc.rows >= limit) return acc;
      return { rows: acc.rows + 1, kept: [...acc.kept, entry] };
    },
    { rows: 0, kept: [] as GroupEntry[] },
  ).kept;
  // A divider that leads no shown row (the last one, or one followed by another) is dropped.
  return cut.filter((entry, index) => entry.kind !== "hour" || (cut[index + 1] !== undefined && cut[index + 1].kind !== "hour"));
}

/** Rows of a group, a bundle counting as one. */
export const rowCount = (entries: GroupEntry[]): number => entries.filter((entry) => entry.kind !== "hour").length;

/** How many rows a group shows before "Show all": Late is never cut. */
export const rowLimitOf = (key: BoardGroupKey): number => (key === "late" || key === "exceptions" ? INF : GROUP_ROW_LIMIT);

/* ── Search and area filter ────────────────────────────────────────────── */

export interface BoardFilter {
  query: string;
  area: TaskCategory | null;
}

export const categoryOf = (item: GroupedTask): TaskCategory => (item.kind === "task" ? item.task.template.category : "cleaning");

/** What a search looks at: the name, the subject and the people on the row. */
function searchTextOf(item: GroupedTask): string {
  if (item.kind === "cleaning") return [item.entry.item.label, ...item.entry.item.doneBy].join(" ");
  const { task } = item;
  const answerers = (task.steps ?? []).map((step) => step.result?.user?.name);
  return [
    taskName(task),
    task.details,
    task.left_by?.name,
    task.left_for?.name,
    task.report_type?.label,
    task.subject_name,
    task.completed_by?.name,
    task.created_by?.name,
    task.skipped_by?.name,
    task.approval?.decided_by?.name,
    ...answerers,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Rows that match the search words (all of them) and the area. */
export function filterItems(items: GroupedTask[], filter: BoardFilter): GroupedTask[] {
  const words = filter.query.toLocaleLowerCase().split(" ").filter(Boolean);
  return items.filter((item) => {
    if (filter.area !== null && categoryOf(item) !== filter.area) return false;
    const text = searchTextOf(item).toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Whether a task is behind: late or due. */
export const isBehind = (item: GroupedTask): boolean => item.status === "late" || item.status === "due";

/** The areas that are behind, the most behind first, with how many rows each has late or due. */
export function areasBehind(items: GroupedTask[]): Array<{ area: TaskCategory; behind: number }> {
  const counts = items.filter(isBehind).reduce((map, item) => map.set(categoryOf(item), (map.get(categoryOf(item)) ?? 0) + 1), new Map<TaskCategory, number>());
  return [...counts].map(([area, behind]) => ({ area, behind })).sort((a, b) => b.behind - a.behind);
}
