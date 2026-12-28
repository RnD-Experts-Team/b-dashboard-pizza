/**
 * Setup's saves replace a whole list, so two things are kept safe here:
 *  - an edit is remembered as "added" and "removed", not as a finished list, and is
 *    applied to the newest list there is: somebody who was added meanwhile stays;
 *  - what the server saved is put into the numbers on screen at once, so a reload
 *    that fails can't bring the old list back for the next save to send again.
 */
import type { KpiPerson, KpiWeek, PeriodKpiResponse } from "@/types/kpi.types";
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

/**
 * Who is sent when somebody corrects who ran a store. The saved list is final: the
 * system never adds to it, so a name that arrived meanwhile must not be lost. The
 * list is only ever empty when it is empty on screen, which has been confirmed.
 */
export function ranList(now: readonly string[], saved: readonly string[], picked: readonly string[]): string[] {
  const merged = withEdit(now, editOf(saved, picked));
  return merged.length > 0 ? merged : [...picked];
}

/** How long the system keeps trying a week: every day until the next week has ended too. */
const FILL_DAYS = 13;

/**
 * Whether the system may still fill in who ran a store that week. It does so daily, for the
 * week that ended last, once Screens is ready. The API doesn't say when it is done, so this
 * only decides whether to suggest waiting, and never whether to warn.
 *   later: the week isn't over · recent: it may be filled in already, or not yet · null: no more
 */
export function fillOf({ week_start, is_over }: Pick<KpiWeek, "week_start" | "is_over">, today: string): "later" | "recent" | null {
  if (!is_over) return "later";
  return today <= addDaysTo(week_start, FILL_DAYS) ? "recent" : null;
}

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
