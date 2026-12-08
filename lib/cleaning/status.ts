import type { DueStatus } from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Cleaning task status helpers (pure, no React).                           */
/*                                                                            */
/*  `done_late` is DONE — the store cleaned, it was just after the deadline.  */
/*  Every place that asks "is this finished?" must go through `isDoneStatus`, */
/*  never `status === "done"`, or a late-but-done task shows up as missing,   */
/*  loses its Undo button and is counted in the manager's backlog.            */
/* ────────────────────────────────────────────────────────────────────────── */

/** Type predicate, so the `false` branch narrows to `"pending" | "overdue"`. */
export function isDoneStatus(status: DueStatus): status is "done" | "done_late" {
  return status === "done" || status === "done_late";
}

/** The four filters a list offers — `done_late` rolls up into `done`. */
export type DueStatusFilter = "all" | "pending" | "done" | "overdue";

/** Does `status` belong under `filter`? (`done` includes `done_late`.) */
export function matchesStatusFilter(status: DueStatus, filter: DueStatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "done") return isDoneStatus(status);
  return status === filter;
}

/** Per-status counts for the four filters; `done_late` counts as `done`. */
export function countByStatus(items: { status: DueStatus }[]): Record<DueStatusFilter, number> {
  const counts: Record<DueStatusFilter, number> = {
    all: items.length,
    pending: 0,
    done: 0,
    overdue: 0,
  };
  for (const item of items) {
    counts[isDoneStatus(item.status) ? "done" : item.status]++;
  }
  return counts;
}

/** Needs attention first: overdue, then pending, then everything finished. */
export const DUE_STATUS_ORDER: Record<DueStatus, number> = {
  overdue: 0,
  pending: 1,
  done_late: 2,
  done: 3,
};

/**
 * Normalise a deadline to `"HH:MM"` — the wire format the API takes and a
 * `<input type="time">` produces. Tolerates `"10:00:00"`; anything else is
 * treated as "no deadline" rather than shown half-parsed.
 */
export function normalizeDueTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})/.exec(value.trim());
  return match ? `${match[1]}:${match[2]}` : null;
}
