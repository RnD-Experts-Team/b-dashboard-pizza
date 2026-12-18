import type { DueItem } from "@/types/cleaning.types";
import type { DisplayStatus } from "@/types/perfect-day.types";
import { isDoneStatus, isNotDoneStatus } from "@/lib/cleaning/status";
import { MS_PER_MINUTE, SOON_MINUTES } from "./constants";
import { timeMs } from "./status";
import { clockTime, type WhenInfo } from "./when";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The store's AuditApp cleaning tasks, as rows of the Perfect Day list.     */
/*  They stay in AuditApp (the source of truth) and are read through the      */
/*  Cleaning Chart's own service; nothing here is copied into Data.           */
/* ────────────────────────────────────────────────────────────────────────── */

const INF = Number.POSITIVE_INFINITY;
/** The length of a due time without seconds: "09:30". */
const HOUR_MINUTE_LENGTH = 5;

/**
 * A list row is picked by one number. A cleaning row uses its AuditApp task id
 * made negative, so it can never collide with a Data task id (and `?task=` in
 * the URL keeps working).
 */
export const cleaningRowId = (taskId: number): number => -taskId;
export const isCleaningRowId = (rowId: number): boolean => rowId < 0;

/** The day's cleaning tasks the list shows. */
export interface CleaningDay {
  items: DueItem[];
  /** YYYY-MM-DD the items are due on. */
  date: string;
}

/** One cleaning task on the board: the item plus its display status and due moment. */
export interface CleaningEntry {
  item: DueItem;
  date: string;
  /** ISO moment of the task's `due_time` on `date`, or null when it has none. */
  dueAt: string | null;
}

/** "HH:mm" or "HH:mm:ss" on `date`, read as the viewer's local clock. */
function dueMoment(date: string, dueTime: string | null | undefined): string | null {
  if (!dueTime) return null;
  const moment = new Date(`${date}T${dueTime.length === HOUR_MINUTE_LENGTH ? `${dueTime}:00` : dueTime}`);
  return Number.isNaN(moment.getTime()) ? null : moment.toISOString();
}

export const toCleaningEntry = (item: DueItem, date: string): CleaningEntry => ({ item, date, dueAt: dueMoment(date, item.dueTime) });

/**
 * AuditApp status to the list's: pending is open (soon / due once its due time is
 * near or past, when it has one), overdue is late, done (on time or late) is done,
 * and a "Can't do" is answered, so it shows as skipped.
 */
export function cleaningStatus(entry: CleaningEntry, nowMs: number): DisplayStatus {
  const { item, dueAt } = entry;
  if (isDoneStatus(item.status)) return "done";
  if (isNotDoneStatus(item.status)) return "skipped";
  if (item.status === "overdue") return "late";
  const due = timeMs(dueAt);
  if (due === null) return "open";
  if (nowMs >= due) return "due";
  return due - nowMs <= SOON_MINUTES * MS_PER_MINUTE ? "soon" : "open";
}

/** Sort key for Now / Next: the due moment, else (overdue) the start of its period, else last. */
export function cleaningDueKey(entry: CleaningEntry, status: DisplayStatus): number {
  const due = timeMs(entry.dueAt);
  if (due !== null) return due;
  if (status !== "late") return INF;
  const start = Date.parse(`${entry.item.period[0]}T00:00:00`);
  return Number.isFinite(start) ? start : INF;
}

/** Sort key for Done: the latest finished first. */
export const cleaningDoneKey = (entry: CleaningEntry): number => -(timeMs(entry.item.doneAt) ?? 0);

/** The row's "when": nothing for a plain open task without a due time. */
export function cleaningWhen(entry: CleaningEntry, status: DisplayStatus, nowMs: number): WhenInfo | null {
  const due = timeMs(entry.dueAt);
  const byStatus: Partial<Record<DisplayStatus, () => WhenInfo | null>> = {
    done: () => {
      const time = clockTime(entry.item.doneAt);
      return time ? { key: "doneAt", time } : null;
    },
    late: () => ({ key: "overdue", at: entry.dueAt ? clockTime(entry.dueAt) : undefined }),
    soon: () => (due === null ? null : { key: "dueIn", minutes: Math.max(0, Math.ceil((due - nowMs) / MS_PER_MINUTE)), at: clockTime(entry.dueAt) }),
    due: () => (due === null ? null : { key: "dueAgo", minutes: Math.max(0, Math.floor((nowMs - due) / MS_PER_MINUTE)), at: clockTime(entry.dueAt) }),
  };
  const plain = (): WhenInfo | null => (entry.dueAt ? { key: "dueAt", time: clockTime(entry.dueAt) } : null);
  return (byStatus[status] ?? plain)();
}

/** What cleaning adds to the day's done / late / total. */
export function cleaningCounts(items: readonly DueItem[]): { done: number; late: number; total: number } {
  return {
    // A "Can't do" is answered, so it counts with the done ones, never as still to do.
    done: items.filter((item) => isDoneStatus(item.status) || isNotDoneStatus(item.status)).length,
    late: items.filter((item) => item.status === "overdue").length,
    total: items.length,
  };
}

/** AuditApp sends task names in lower case ("dough racks"): shown with a capital first letter, the data untouched. */
export function cleaningLabel(item: Pick<DueItem, "label">): string {
  const label = item.label.trim();
  return label.charAt(0).toLocaleUpperCase() + label.slice(1);
}
