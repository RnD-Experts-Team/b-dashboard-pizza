/**
 * Setup's saves replace a whole list, so two things are kept safe here:
 *  - an edit is remembered as "added" and "removed", not as a finished list, and is
 *    applied to the newest list there is: somebody who was added meanwhile stays;
 *  - what the server saved is put into the numbers on screen at once, so a reload
 *    that fails can't bring the old list back for the next save to send again.
 */
import type { KpiPerson, PeriodKpiResponse } from "@/types/kpi.types";
import { isDoubler, ranKey } from "./managers";
import { addDaysTo } from "./periods";

export interface ListEdit<T> {
  added: readonly T[];
  removed: readonly T[];
}

export function editOf<T>(saved: readonly T[], next: readonly T[]): ListEdit<T> {
  const [before, after] = [new Set(saved), new Set(next)];
  return { added: [...after].filter((item) => !before.has(item)), removed: [...before].filter((item) => !after.has(item)) };
}

/** The list with the edit on it, each item once. */
export function withEdit<T>(saved: readonly T[], { added, removed }: ListEdit<T>): T[] {
  const gone = new Set(removed);
  return [...new Set([...saved.filter((item) => !gone.has(item)), ...added])];
}

/** The same members, whatever their order. */
export function sameMembers<T>(a: readonly T[], b: readonly T[]): boolean {
  const set = new Set(b);
  return a.length === b.length && a.every((item) => set.has(item));
}

export const doublerIds = (data: Pick<PeriodKpiResponse, "managers" | "saved">): number[] =>
  data.saved?.doublers ?? data.managers.filter(isDoubler).map((manager) => manager.user_id);

/* What was saved, shown until the server's new numbers arrive and replace it. */

export function withWeeks(data: PeriodKpiResponse, starts: readonly string[], today: string): PeriodKpiResponse {
  const known = new Map(data.weeks.map((week) => [week.week_start, week]));
  const weeks = [...starts].sort().map((week_start) => {
    const week_end = addDaysTo(week_start, 6);
    return known.get(week_start) ?? { week_start, week_end, is_over: week_end < today };
  });
  return { ...data, weeks };
}

export const withDoublers = (data: PeriodKpiResponse, ids: readonly number[]): PeriodKpiResponse => ({
  ...data,
  saved: { ...data.saved, doublers: [...ids] },
});

export const withRan = (data: PeriodKpiResponse, weekStart: string, store: string, people: readonly KpiPerson[]): PeriodKpiResponse => ({
  ...data,
  saved: { ...data.saved, ran: { ...data.saved?.ran, [ranKey(weekStart, store)]: [...people] } },
});
