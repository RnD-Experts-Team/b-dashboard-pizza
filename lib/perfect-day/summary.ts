import type { DisplayStatus, TaskInstance } from "@/types/perfect-day.types";
import { countsAsDone, displayStatus, isActionable, isAlerting, isSnoozed, timeMs } from "./status";

export type ChipTone = "idle" | "soon" | "due";

export interface DaySummary {
  /** Done tasks, plus reports sent for approval or rejected: the manager's part is over. */
  done: number;
  /** Late tasks (past their late time, or overdue in AuditApp). */
  late: number;
  /** Still to do and not late: neither done, late, skipped nor missed. */
  left: number;
  /** Every task of the day except the cancelled ones. */
  total: number;
  /** The task the chip names: the most urgent open one, or the next one coming. */
  next: TaskInstance | null;
  nextStatus: DisplayStatus | null;
  tone: ChipTone;
}

const INF = Number.POSITIVE_INFINITY;

/** Lower sorts first: ringing, then soon, then everything else. */
const REST = 2;
const URGENCY: Record<DisplayStatus, number> = {
  late: 0,
  due: 0,
  soon: 1,
  open: REST,
  upcoming: REST,
  done: REST,
  waiting_approval: REST,
  rejected: REST,
  skipped: REST,
  missed: REST,
  cancelled: REST,
};
const urgency = (status: DisplayStatus): number => URGENCY[status];

/**
 * The bar chip: "✓ 5/12 · Opening cash in 8m". The named task is the most
 * overdue alerting one, else the soonest due. Tone is `due` while anything
 * rings, `soon` while anything is close, else `idle`. `extra` is what the day
 * holds beyond the Data tasks (the AuditApp cleaning tasks): it only adds to the
 * done / total counts.
 */
export function summarize(tasks: TaskInstance[], nowMs: number, extra: { done: number; late: number; total: number } = { done: 0, late: 0, total: 0 }): DaySummary {
  const live = tasks.filter((task) => task.status !== "cancelled");
  const open = live
    .map((task) => ({ task, status: displayStatus(task, nowMs) }))
    .filter((item) => item.task.status === "open")
    .sort(
      (a, b) =>
        urgency(a.status) - urgency(b.status) ||
        (timeMs(a.task.due_at) ?? INF) - (timeMs(b.task.due_at) ?? INF) ||
        a.task.id - b.task.id,
    );
  const first = open[0] ?? null;
  const toneChecks: Array<[ChipTone, boolean]> = [
    ["due", open.some((i) => isAlerting(i.status))],
    ["soon", open.some((i) => i.status === "soon")],
  ];
  const tone: ChipTone = toneChecks.find(([, applies]) => applies)?.[0] ?? "idle";
  const count = (status: DisplayStatus): number => live.filter((task) => displayStatus(task, nowMs) === status).length;
  const done = live.filter((task) => countsAsDone(displayStatus(task, nowMs))).length + extra.done;
  const late = count("late") + extra.late;
  const total = live.length + extra.total;
  const stopped = count("skipped") + count("missed");
  return {
    done,
    late,
    left: Math.max(0, total - done - late - stopped),
    total,
    next: first?.task ?? null,
    nextStatus: first?.status ?? null,
    tone,
  };
}

/** Tasks that should ring now: due or late, and not snoozed. */
export function ringingTasks(tasks: TaskInstance[], nowMs: number): TaskInstance[] {
  return tasks.filter((task) => {
    const status = displayStatus(task, nowMs);
    return isActionable(status) && isAlerting(status) && !isSnoozed(task, nowMs);
  });
}
