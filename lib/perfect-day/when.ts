import type { DisplayStatus, TaskInstance } from "@/types/perfect-day.types";
import { MS_PER_MINUTE } from "./constants";
import { timeMs } from "./status";

/**
 * The "when" text of a row, as data so the words stay in i18n:
 * `dueIn` "due in 8m", `dueAgo` "due 5m ago", `lateBy` "late by 12m",
 * `appearsAt` "from 09:00", `doneAt` "done 10:32", `overdue` (a cleaning task
 * past its period), plus the plain statuses.
 */
export type WhenKey =
  | "dueIn"
  | "dueAgo"
  | "lateBy"
  | "appearsAt"
  | "doneAt"
  | "skipped"
  | "missed"
  | "cancelled"
  | "dueAt"
  | "overdue";

export interface WhenInfo {
  key: WhenKey;
  /** Whole minutes for dueIn / dueAgo / lateBy. */
  minutes?: number;
  /** Local clock time "HH:MM" for appearsAt / doneAt / dueAt. */
  time?: string;
  /** Local clock time "HH:MM" the task was due, for dueIn / dueAgo / lateBy, so every row can show a time. */
  at?: string;
}

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });

/** "HH:MM" in the viewer's time zone, or "" for a bad value. */
export function clockTime(iso: string | null | undefined): string {
  const ms = timeMs(iso);
  return ms === null ? "" : clock.format(new Date(ms));
}

const minutesBetween = (fromMs: number, toMs: number): number => Math.max(0, Math.floor((toMs - fromMs) / MS_PER_MINUTE));

/** Rounds up, so "due in 0m" never shows while there is still time. */
const minutesUntil = (toMs: number, nowMs: number): number => Math.max(0, Math.ceil((toMs - nowMs) / MS_PER_MINUTE));

export function whenInfo(task: TaskInstance, status: DisplayStatus, nowMs: number): WhenInfo {
  const due = timeMs(task.due_at);
  const late = timeMs(task.late_at);
  const byStatus: Record<DisplayStatus, () => WhenInfo> = {
    upcoming: () => ({ key: "appearsAt", time: clockTime(task.appears_at) }),
    open: () => (due === null ? { key: "dueAt", time: "" } : { key: "dueAt", time: clockTime(task.due_at) }),
    soon: () => ({ key: "dueIn", minutes: due === null ? 0 : minutesUntil(due, nowMs), at: clockTime(task.due_at) }),
    due: () => ({ key: "dueAgo", minutes: due === null ? 0 : minutesBetween(due, nowMs), at: clockTime(task.due_at) }),
    late: () => ({ key: "lateBy", minutes: late === null ? 0 : minutesBetween(late, nowMs), at: clockTime(task.due_at) }),
    done: () => ({ key: "doneAt", time: clockTime(task.completed_at) }),
    waiting_approval: () => ({ key: "doneAt", time: clockTime(task.completed_at) }),
    rejected: () => ({ key: "doneAt", time: clockTime(task.completed_at) }),
    skipped: () => ({ key: "skipped" }),
    missed: () => ({ key: "missed" }),
    cancelled: () => ({ key: "cancelled" }),
  };
  return byStatus[status]();
}
