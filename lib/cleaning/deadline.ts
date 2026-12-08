import type { DueStatus } from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Deadline display helpers (pure, no React).                               */
/*                                                                            */
/*  The SERVER decides on time vs late: `status` is `pending` / `overdue` /   */
/*  `done` / `done_late`, and `due_at` is FROZEN on a completion when the     */
/*  work is logged. Nothing here re-judges that. These helpers only support  */
/*  what is DRAWN — the "due soon" hint on a task that is still pending.      */
/*  Recomputing lateness from the task's current `due_time` would contradict  */
/*  the API and re-judge reports stores have already seen.                    */
/* ────────────────────────────────────────────────────────────────────────── */

/** A pending task this close to its deadline gets the amber "due in N min" hint. */
export const DUE_SOON_MINUTES = 60;

/** Whole minutes from `now` until `dueAt`, or null when there is no usable moment. */
export function minutesUntil(dueAt: string | null | undefined, now: number): number | null {
  if (!dueAt) return null;
  // "2026-11-29 10:00:00" (Laravel) is implementation-defined for Date.parse —
  // a "T" puts every engine on the standard ISO path.
  const normalised = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(dueAt) ? dueAt.replace(" ", "T") : dueAt;
  const at = Date.parse(normalised);
  return Number.isNaN(at) ? null : Math.ceil((at - now) / 60_000);
}

/**
 * Minutes left when a PENDING task is inside the "due soon" window, else null.
 *
 * Only for a task that has a deadline of its own: with no `due_time` the API's
 * `due_at` is just the end of the period's last day, and "due in 40 min" at
 * 23:20 would be a deadline nobody set.
 */
export function dueSoonMinutes(
  item: { status: DueStatus; dueTime: string | null; dueAt: string | null },
  now: number
): number | null {
  if (item.status !== "pending" || !item.dueTime) return null;
  const minutes = minutesUntil(item.dueAt, now);
  return minutes != null && minutes > 0 && minutes <= DUE_SOON_MINUTES ? minutes : null;
}
