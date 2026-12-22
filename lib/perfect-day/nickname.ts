import type { GroupedTask } from "./sort";
import { countsAsDone, isFinished } from "./status";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The store day's nickname: a friendly name for how much of the day's work  */
/*  was finished on time. Pure functions; the words live in i18n              */
/*  (`perfectDay.nickname`), the drawings in components/perfect-day/nickname. */
/* ────────────────────────────────────────────────────────────────────────── */

export type Nickname = "legend" | "rockstar" | "onFire" | "smooth" | "comeback" | "turtle" | "snooze" | "couch" | "warmingUp";

/** Fewer judged tasks than this say nothing about the day yet. */
export const MIN_JUDGED = 3;

/** The lowest on-time share (0 to 1) each name needs, best first. */
const BY_SHARE: ReadonlyArray<readonly [number, Nickname]> = [
  [1, "rockstar"],
  [0.9, "onFire"],
  [0.75, "smooth"],
  [0.5, "turtle"],
  [0.25, "snooze"],
  [0, "couch"],
];
/** Below this share, a store that finished everything it was late with is a comeback. */
const COMEBACK_BELOW = 0.75;

/** Higher is better; tells a step up from a step down. */
const RANK: Record<Nickname, number> = { couch: 0, snooze: 1, turtle: 2, warmingUp: 3, comeback: 4, smooth: 5, onFire: 6, rockstar: 7, legend: 8 };

export interface DayScore {
  onTime: number;
  /** Late now, finished late, or missed. */
  notOnTime: number;
  lateNow: number;
  finishedLate: number;
  /** Still open, whether or not it is due yet. */
  open: number;
}

const wasLate = (row: GroupedTask): boolean => (row.kind === "task" ? row.task.was_late : row.entry.item.status === "done_late");

/**
 * Counts what can be judged: finished tasks, late ones and missed ones. A task that is not late
 * yet is only `open`, so nobody is marked down for the evening's work in the morning. Skipped
 * (it has a reason) and cancelled tasks count for nothing.
 */
export function scoreDay(rows: readonly GroupedTask[]): DayScore {
  const count = (applies: (row: GroupedTask) => boolean): number => rows.filter(applies).length;
  const finishedLate = count((row) => countsAsDone(row.status) && wasLate(row));
  const lateNow = count((row) => row.status === "late");
  return {
    onTime: count((row) => countsAsDone(row.status) && !wasLate(row)),
    notOnTime: finishedLate + lateNow + count((row) => row.status === "missed"),
    lateNow,
    finishedLate,
    open: count((row) => !isFinished(row.status)),
  };
}

/** The day's name, or null when the day has no tasks. */
export function nicknameOf(score: DayScore): Nickname | null {
  const judged = score.onTime + score.notOnTime;
  if (judged + score.open === 0) return null;
  if (judged < MIN_JUDGED) return "warmingUp";
  if (score.notOnTime === 0 && score.open === 0) return "legend";
  const share = score.onTime / judged;
  if (share < COMEBACK_BELOW && score.lateNow === 0 && score.finishedLate > 0) return "comeback";
  return BY_SHARE.find(([from]) => share >= from)?.[1] ?? "couch";
}

/** True when `next` is a better name than `previous` (or there was none). */
export const isStepUp = (previous: Nickname | null, next: Nickname): boolean => previous === null || RANK[next] > RANK[previous];
