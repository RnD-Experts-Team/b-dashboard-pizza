/**
 * The settled part of the live counter (contract 2 §C): the numbers the report will say for the
 * current shift up to `until`, as ScreensPizza computed them. Pure helpers, unit tested
 * (settled.test.ts); the hook is lib/hooks/use-my-screen-usage.ts.
 */

import type { SettledUsage } from "./types";

const MS_PER_MINUTE = 60_000;
/** "Checking the last N min" only once at least this much is still being checked. */
export const CHECKING_SHOWN_FROM_MS = MS_PER_MINUTE;

/** What the counter shows as its numbers for one shift, seconds. */
export interface ShownSettled {
  /** The shift (its start, ms); null when not on a shift. */
  since: number | null;
  present: number;
  talking: number;
}

export interface SettledDrop {
  measure: "present" | "talking";
  shown: number;
  server: number;
}

/** The numbers shown from a settled answer; a person not on a shift has nothing settled yet. */
export function shownOf(settled: SettledUsage | null): ShownSettled {
  if (!settled) return { since: null, present: 0, talking: 0 };
  return { since: settled.since, present: settled.totals.present, talking: settled.totals.talking };
}

/**
 * The measures the server now puts lower than what this page already showed for the same shift.
 * This should not happen (settled time is final); the caller logs it and still shows the server's
 * number: correct beats monotonic. A new shift starts over.
 */
export function settledDrops(prev: ShownSettled | null, next: ShownSettled): SettledDrop[] {
  if (!prev || prev.since === null || prev.since !== next.since) return [];
  const measures: SettledDrop["measure"][] = ["present", "talking"];
  return measures
    .filter((measure) => next[measure] < prev[measure])
    .map((measure) => ({ measure, shown: prev[measure], server: next[measure] }));
}

/** Whole minutes still being checked (rounded up), 0 when under CHECKING_SHOWN_FROM_MS. */
export function checkingMinutes(until: number, now: number): number {
  const lag = now - until;
  return lag < CHECKING_SHOWN_FROM_MS ? 0 : Math.ceil(lag / MS_PER_MINUTE);
}
