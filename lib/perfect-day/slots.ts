import type { DisplayStatus, TaskInstance } from "@/types/perfect-day.types";
import type { GroupedTask } from "./sort";
import { displayStatus, isFinished, timeMs } from "./status";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Interval checks (the 30-minute waste check): the engine makes one task    */
/*  per slot. The list folds a template's slots of one day into ONE row, and  */
/*  the opened slot shows the day's strip, built from the same day list.      */
/* ────────────────────────────────────────────────────────────────────────── */

const INTERVAL_SOURCE = "interval";
const INF = Number.POSITIVE_INFINITY;

export const isSlot = (task: Pick<TaskInstance, "source_type">): boolean => task.source_type === INTERVAL_SOURCE;

const seriesKey = (task: TaskInstance): string => `${task.template.id}|${task.business_date}`;

const dueOf = (task: TaskInstance): number => timeMs(task.due_at) ?? INF;

/** The day's slots of the same interval template as `task`, in time order. Empty for any other task. */
export function slotsOf(task: TaskInstance, tasks: readonly TaskInstance[]): TaskInstance[] {
  if (!isSlot(task)) return [];
  const key = seriesKey(task);
  return tasks.filter((other) => isSlot(other) && seriesKey(other) === key).sort((a, b) => dueOf(a) - dueOf(b) || a.id - b.id);
}

/** How the day's slots stand, for the row and the strip legend. */
export interface SlotTally {
  total: number;
  done: number;
  /** Open past their late time, or marked missed: a later slot never covers them. */
  overdue: number;
  /** The times of the overdue slots ("10:30"), oldest first. */
  overdueAt: string[];
}

const OVERDUE: ReadonlySet<DisplayStatus> = new Set(["late", "missed"]);

export function tallySlots(slots: readonly TaskInstance[], nowMs: number, clock: (iso: string) => string): SlotTally {
  const statuses = slots.map((slot) => ({ slot, status: displayStatus(slot, nowMs) }));
  const overdue = statuses.filter(({ status }) => OVERDUE.has(status));
  return {
    total: slots.length,
    done: statuses.filter(({ status }) => status === "done").length,
    overdue: overdue.length,
    overdueAt: overdue.map(({ slot }) => clock(slot.due_at)),
  };
}

/** Which slot stands for the day in the list: the oldest late one, else the one due now, else the next, else the last finished. */
function leadOf(rows: Array<Extract<GroupedTask, { kind: "task" }>>, nowMs: number): Extract<GroupedTask, { kind: "task" }> {
  const byDue = [...rows].sort((a, b) => dueOf(a.task) - dueOf(b.task));
  const picks: Array<(row: (typeof rows)[number]) => boolean> = [
    (row) => row.status === "late",
    (row) => row.status === "due",
    (row) => !isFinished(row.status) && dueOf(row.task) >= nowMs,
    (row) => !isFinished(row.status),
  ];
  const found = picks.map((test) => byDue.find(test)).find(Boolean);
  return found ?? byDue[byDue.length - 1];
}

/**
 * The list with each interval template's slots of a day folded into one row, the lead slot.
 * The lead carries the whole day in `slots`, so the row can draw the strip.
 */
export function foldSlots(rows: GroupedTask[], nowMs: number): GroupedTask[] {
  const series = rows.reduce((map, row) => {
    if (row.kind === "task" && isSlot(row.task)) map.set(seriesKey(row.task), [...(map.get(seriesKey(row.task)) ?? []), row]);
    return map;
  }, new Map<string, Array<Extract<GroupedTask, { kind: "task" }>>>());
  const leads = new Map([...series.values()].map((members) => [leadOf(members, nowMs).id, members]));
  return rows.flatMap((row): GroupedTask[] => {
    if (row.kind !== "task" || !isSlot(row.task)) return [row];
    const members = leads.get(row.id);
    if (!members) return [];
    return [{ ...row, slots: [...members].sort((a, b) => dueOf(a.task) - dueOf(b.task)).map((member) => member.task) }];
  });
}
