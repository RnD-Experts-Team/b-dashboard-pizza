import type { DisplayStatus, TaskInstance } from "@/types/perfect-day.types";
import { MS_PER_MINUTE, SOON_MINUTES } from "./constants";

/** Statuses that are over: done, sent for approval, rejected, skipped, missed, cancelled. */
const FINISHED_STATUSES: readonly DisplayStatus[] = ["done", "waiting_approval", "rejected", "skipped", "missed", "cancelled"];
/** What a manager counts as done: a report that was sent (waiting) or turned down (rejected) is theirs to have finished. */
const DONE_STATUSES: readonly DisplayStatus[] = ["done", "waiting_approval", "rejected"];

const timeOf = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
};

/**
 * What the list shows for a task: the server's status refined by the clock.
 * An open task is `upcoming` before it appears, `soon` within SOON_MINUTES of
 * its due time, `due` once due, `late` once past `late_at`.
 */
export function displayStatus(task: Pick<TaskInstance, "status" | "appears_at" | "due_at" | "late_at">, nowMs: number): DisplayStatus {
  if (task.status !== "open") return task.status;
  const appears = timeOf(task.appears_at);
  const due = timeOf(task.due_at);
  const late = timeOf(task.late_at);
  if (late !== null && nowMs >= late) return "late";
  if (due !== null && nowMs >= due) return "due";
  if (due !== null && due - nowMs <= SOON_MINUTES * MS_PER_MINUTE && (appears === null || nowMs >= appears)) return "soon";
  if (appears !== null && nowMs < appears) return "upcoming";
  return "open";
}

/** Done, waiting for approval or rejected: the manager's part is over. */
export const countsAsDone = (status: DisplayStatus): boolean => DONE_STATUSES.includes(status);

export const isFinished = (status: DisplayStatus): boolean => FINISHED_STATUSES.includes(status);

/** Open, soon, due or late: the task can still be worked on. */
export const isActionable = (status: DisplayStatus): boolean => !isFinished(status) && status !== "upcoming";

/** `due` and `late` are the two that ring. */
export const isAlerting = (status: DisplayStatus): boolean => status === "due" || status === "late";

/** A snoozed task stays quiet until its snooze ends. */
export function isSnoozed(task: Pick<TaskInstance, "snoozed_until">, nowMs: number): boolean {
  const until = timeOf(task.snoozed_until);
  return until !== null && until > nowMs;
}

export const timeMs = timeOf;
