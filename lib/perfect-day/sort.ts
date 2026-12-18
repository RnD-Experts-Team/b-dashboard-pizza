import type { ApprovalTask, TaskInstance } from "@/types/perfect-day.types";
import { cleaningDoneKey, cleaningDueKey, cleaningRowId, cleaningStatus, toCleaningEntry, type CleaningDay, type CleaningEntry } from "./cleaning";
import { displayStatus, timeMs } from "./status";

/** One row of the list: a Data task, or an AuditApp cleaning task. `id` is what a row is picked by. */
export type GroupedTask =
  | {
      kind: "task";
      id: number;
      task: TaskInstance;
      status: ReturnType<typeof displayStatus>;
      /** An interval check folded into one row: the day's slots, in time order (this row is one of them). */
      slots?: TaskInstance[];
    }
  | { kind: "cleaning"; id: number; entry: CleaningEntry; status: ReturnType<typeof displayStatus> };

export type CleaningGroupedTask = Extract<GroupedTask, { kind: "cleaning" }>;

const INF = Number.POSITIVE_INFINITY;

/** When the row is due (ms); a row without a due time sorts last. */
export const dueKey = (item: GroupedTask): number => (item.kind === "task" ? (timeMs(item.task.due_at) ?? INF) : cleaningDueKey(item.entry, item.status));

/** Latest finished first once sorted ascending. */
const doneKey = (item: GroupedTask): number =>
  item.kind === "task" ? -(timeMs(item.task.completed_at) ?? timeMs(item.task.due_at) ?? 0) : cleaningDoneKey(item.entry);

/** Data tasks (id > 0) and cleaning tasks (id < 0) never tie on id; a tie goes by id either way. */
const byId = (a: GroupedTask, b: GroupedTask): number => a.id - b.id;

/** Soonest due first (the most overdue first inside Late). */
export const sortByDue = (items: readonly GroupedTask[]): GroupedTask[] => [...items].sort((a, b) => dueKey(a) - dueKey(b) || byId(a, b));

/** Latest finished first. */
export const sortNewestFirst = (items: readonly GroupedTask[]): GroupedTask[] => [...items].sort((a, b) => doneKey(a) - doneKey(b) || byId(a, b));

/** Every Data task and cleaning task of the day as list rows, with the status the clock gives them. */
export function toGroupedTasks(tasks: readonly TaskInstance[], nowMs: number, cleaning?: CleaningDay): GroupedTask[] {
  const taskRows = tasks.map((task): GroupedTask => ({ kind: "task", id: task.id, task, status: displayStatus(task, nowMs) }));
  const cleaningRows = cleaning
    ? cleaning.items.map((due): GroupedTask => {
        const entry = toCleaningEntry(due, cleaning.date);
        return { kind: "cleaning", id: cleaningRowId(due.taskId), entry, status: cleaningStatus(entry, nowMs) };
      })
    : [];
  return [...taskRows, ...cleaningRows];
}

/** To approve: the oldest request first, then by id. */
export function sortApprovals<T extends ApprovalTask>(tasks: readonly T[]): T[] {
  const requested = (task: T): number => timeMs(task.approval.requested_at) ?? INF;
  return [...tasks].sort((a, b) => requested(a) - requested(b) || a.id - b.id);
}

/** Pending approvals grouped by store number, each group oldest first. */
export function approvalsByStore<T extends ApprovalTask>(tasks: readonly T[]): Map<string, T[]> {
  return sortApprovals(tasks).reduce((groups, task) => {
    groups.set(task.store_id, [...(groups.get(task.store_id) ?? []), task]);
    return groups;
  }, new Map<string, T[]>());
}
