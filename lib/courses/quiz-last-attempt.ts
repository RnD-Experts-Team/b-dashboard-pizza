/* ────────────────────────────────────────────────────────────────────────── */
/*  The learner's LAST quiz attempt, remembered on this device.               */
/*                                                                            */
/*  The learner API does not send a person their own past answers (only HQ's  */
/*  person report has them), so a quiz opened again after a reload could show */
/*  the right answers but not what the person picked. Right after a submit    */
/*  the page holds both, so it keeps them here, per user and lesson, and the  */
/*  review reads them back.                                                   */
/*                                                                            */
/*  Best-effort and display-only: nothing is scored from it. It is used ONLY  */
/*  when its attempt number equals the server's `attempts_used`, so a newer   */
/*  attempt made on another device is never shown as if it were the last.     */
/*  Pure apart from localStorage; every failure (private mode, quota) is      */
/*  swallowed.                                                                */
/* ────────────────────────────────────────────────────────────────────────── */

import type { Selection } from "@/lib/courses/quiz-answers";

export interface LastAttempt {
  /** The server's attempt number this belongs to. */
  attemptNo: number;
  score: number;
  /** Question id → option ids the person picked. */
  selection: Selection;
  /** Question id → points the server gave. */
  points: Record<string, number>;
}

const PREFIX = "courses:quiz-last:";
/** A year; an old review is harmless but not worth keeping forever. */
const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

function keyOf(userId: string | number, lessonId: number): string {
  return `${PREFIX}${userId}:${lessonId}`;
}

export function saveLastAttempt(userId: string | number | null | undefined, lessonId: number, attempt: LastAttempt): void {
  if (userId === null || userId === undefined || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keyOf(userId, lessonId), JSON.stringify({ ...attempt, savedAt: Date.now() }));
  } catch {
    /* best effort */
  }
}

/** The saved attempt, but only when it is the server's latest (`attemptsUsed`). */
export function loadLastAttempt(
  userId: string | number | null | undefined,
  lessonId: number,
  attemptsUsed: number,
): LastAttempt | null {
  if (userId === null || userId === undefined || typeof window === "undefined" || attemptsUsed <= 0) return null;
  try {
    const raw = window.localStorage.getItem(keyOf(userId, lessonId));
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<LastAttempt> & { savedAt?: number };
    if (
      typeof data.attemptNo !== "number" ||
      data.attemptNo !== attemptsUsed ||
      typeof data.score !== "number" ||
      !data.selection ||
      typeof data.selection !== "object" ||
      !data.points ||
      typeof data.points !== "object"
    ) {
      return null;
    }
    if (typeof data.savedAt === "number" && Date.now() - data.savedAt > MAX_AGE_MS) return null;
    return { attemptNo: data.attemptNo, score: data.score, selection: data.selection as Selection, points: data.points };
  } catch {
    return null;
  }
}
