/**
 * Sorting the schedule's rows by clicking a column header.
 *
 *   Employee -> A–Z, then Z–A
 *   a day    -> who comes in first that day, then who comes in last
 *               (people not working that day always go to the bottom)
 *   Hours    -> most hours first, then least
 *
 * A third click goes back to the server's own order. Pure; the grid supplies
 * the starts and hours of whatever view is on screen.
 */

export type RosterSortKey =
  | { kind: "name" }
  | { kind: "hours" }
  | { kind: "day"; dayIndex: number };

export type RosterSort = (RosterSortKey & { dir: "asc" | "desc" }) | null;

/** Small hours belong to the night before, so 01:00 sorts after 23:00. */
const BUSINESS_DAY_CUTOFF_HOUR = 5;

/** Minutes into the business day, for ordering start times. */
export function businessMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  const minutes = h * 60 + (m || 0);
  return h < BUSINESS_DAY_CUTOFF_HOUR ? minutes + 1440 : minutes;
}

function sameKey(a: RosterSortKey, b: RosterSortKey): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind !== "day" || a.dayIndex === (b as { dayIndex: number }).dayIndex;
}

/** The first click on Hours means "most first"; the others start ascending. */
function firstDir(key: RosterSortKey): "asc" | "desc" {
  return key.kind === "hours" ? "desc" : "asc";
}

/** What a click on a header does: first order, the other order, then off. */
export function nextSort(current: RosterSort, clicked: RosterSortKey): RosterSort {
  if (!current || !sameKey(current, clicked)) {
    return { ...clicked, dir: firstDir(clicked) };
  }
  if (current.dir === firstDir(clicked)) {
    return { ...clicked, dir: current.dir === "asc" ? "desc" : "asc" };
  }
  return null;
}

/** The active direction for a header, or null when it isn't the sorted one. */
export function sortDirFor(
  current: RosterSort,
  key: RosterSortKey,
): "asc" | "desc" | null {
  return current && sameKey(current, key) ? current.dir : null;
}

export function sortRoster<E extends { id: string; name: string }>(
  employees: E[],
  sort: RosterSort,
  data: {
    /** Earliest start (business minutes) of an employee on a day, or null. */
    startOn: (employeeId: string, dayIndex: number) => number | null;
    hours: Record<string, number>;
  },
): E[] {
  if (!sort) return employees;
  const sign = sort.dir === "asc" ? 1 : -1;
  const indexed = employees.map((e, i) => ({ e, i }));

  indexed.sort((a, b) => {
    let diff = 0;
    if (sort.kind === "name") {
      diff = sign * a.e.name.localeCompare(b.e.name);
    } else if (sort.kind === "hours") {
      diff = sign * ((data.hours[a.e.id] ?? 0) - (data.hours[b.e.id] ?? 0));
    } else {
      const sa = data.startOn(a.e.id, sort.dayIndex);
      const sb = data.startOn(b.e.id, sort.dayIndex);
      // Not working that day: always last, whichever way round.
      if (sa === null && sb === null) diff = 0;
      else if (sa === null) diff = 1;
      else if (sb === null) diff = -1;
      else diff = sign * (sa - sb);
    }
    // Ties keep the server's order.
    return diff !== 0 ? diff : a.i - b.i;
  });

  return indexed.map((x) => x.e);
}
