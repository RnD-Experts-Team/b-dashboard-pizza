/**
 * Reading the managers list: who changed since they were paid, who ran which store
 * and the flex days of the period. Counting and grouping only, never scoring.
 */
import type { KpiPayment, KpiPerson, ManagerKpi, PeriodKpiResponse } from "@/types/kpi.types";

export const isDoubler = (manager: { position: string }): boolean => manager.position.trim().toLowerCase() === "doubler";

/**
 * The KPI is no longer what the person was paid on. The API's own `difference`
 * decides; without one (a KPI that went away has none) the two KPIs are compared.
 */
export function changedSincePaid({ kpi, paid }: ManagerKpi): boolean {
  if (!paid) return false;
  return paid.difference === null ? paid.kpi !== kpi : paid.difference !== 0;
}

/** The period was saved, but this person wasn't in it yet. */
export const missingFromPayment = (manager: ManagerKpi, anyPaid: boolean): boolean => anyPaid && !manager.paid && manager.kpi !== null;

export interface PaidSummary {
  /** The newest version anyone here was paid on, null = the period was never saved. */
  version: number | null;
  savedAt: string | null;
  changed: ManagerKpi[];
  added: ManagerKpi[];
}

export function paidSummary(managers: ManagerKpi[]): PaidSummary {
  const latest = managers.reduce<ManagerKpi["paid"]>(
    (best, manager) => (manager.paid && (!best || manager.paid.version > best.version) ? manager.paid : best),
    null,
  );
  return {
    version: latest?.version ?? null,
    savedAt: latest?.saved_at ?? null,
    changed: managers.filter(changedSincePaid),
    added: managers.filter((manager) => missingFromPayment(manager, latest !== null)),
  };
}

export interface PaidChange {
  user_id: number;
  name: string;
  /** `left`: paid in that version, but not one of the period's managers any more. */
  kind: "moved" | "added" | "left";
  /** The API's own number, null when it sent none. */
  difference: number | null;
  before: number | null;
  now: number | null;
}

/**
 * Who a new version would change. The newest saved version is compared with the
 * managers, unless the managers were loaded after it and already know a newer one.
 */
export function changesSince(managers: ManagerKpi[], latest: Pick<KpiPayment, "version" | "managers"> | null): PaidChange[] {
  const summary = paidSummary(managers);
  if (!latest || (summary.version ?? 0) > latest.version) {
    return [
      ...summary.changed.map((m) => change(m, "moved", m.paid?.difference ?? null, m.paid?.kpi ?? null, m.kpi)),
      ...summary.added.map((m) => change(m, "added", null, null, m.kpi)),
    ];
  }
  const paidOn = new Map(latest.managers.map((m) => [m.user_id, m]));
  const here = new Set(managers.map((m) => m.user_id));
  const out: PaidChange[] = [];
  for (const manager of managers) {
    const row = paidOn.get(manager.user_id);
    if (!row) {
      if (manager.kpi !== null) out.push(change(manager, "added", null, null, manager.kpi));
      continue;
    }
    const told = manager.paid?.version === latest.version ? manager.paid.difference : null;
    if (told === null ? row.kpi !== manager.kpi : told !== 0) out.push(change(manager, "moved", told, row.kpi, manager.kpi));
  }
  for (const row of latest.managers) if (!here.has(row.user_id) && row.kpi !== null) out.push(change(row, "left", null, row.kpi, null));
  return out;
}

const change = (
  { user_id, name }: { user_id: number; name: string },
  kind: PaidChange["kind"],
  difference: number | null,
  before: number | null,
  now: number | null,
): PaidChange => ({ user_id, name, kind, difference, before, now });

export type ManagerSort = "kpi" | "name" | "base" | "difference";

/** Biggest first for numbers, A to Z for names; whoever has no number yet goes last. */
export function sortManagers(managers: ManagerKpi[], by: ManagerSort, descending: boolean): ManagerKpi[] {
  const valueOf = (m: ManagerKpi) => (by === "difference" ? (m.paid?.difference ?? null) : by === "base" ? m.base : m.kpi);
  const byName = (a: ManagerKpi, b: ManagerKpi) => a.name.localeCompare(b.name);
  return [...managers].sort((a, b) => {
    if (by === "name") return descending ? byName(b, a) : byName(a, b);
    const [x, y] = [valueOf(a), valueOf(b)];
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
    return (descending ? y - x : x - y) || byName(a, b);
  });
}

/** "2026-10-13|03795-00001" → the people who ran that store that week. */
export function whoRan({ managers, saved }: Pick<PeriodKpiResponse, "managers" | "saved">): Map<string, KpiPerson[]> {
  const map = new Map<string, KpiPerson[]>();
  for (const manager of managers) {
    for (const week of manager.weeks) {
      for (const { store } of week.stores) {
        const key = ranKey(week.week_start, store);
        const people = map.get(key) ?? [];
        if (!people.some((p) => p.id === manager.user_id)) people.push({ id: manager.user_id, name: manager.name });
        map.set(key, people);
      }
    }
  }
  for (const [key, people] of Object.entries(saved?.ran ?? {})) map.set(key, people);
  return map;
}

export const ranKey = (weekStart: string, store: string): string => `${weekStart}|${store}`;

export interface RecordedFlexDay {
  id: number;
  date: string;
  absent: { user_id: number; name: string; points: number | null } | null;
  covering: { user_id: number; name: string; points: number | null } | null;
}

/**
 * The period's flex days, one row each. A flex day appears twice in the response
 * (once under each person), so both halves are joined by the day's id. Each half
 * also names the other person, which fills a side that has no manager row.
 */
export function recordedFlexDays({ managers }: Pick<PeriodKpiResponse, "managers">): RecordedFlexDay[] {
  const byId = new Map<number, RecordedFlexDay>();
  const rowFor = (id: number, date: string): RecordedFlexDay => {
    const row = byId.get(id) ?? { id, date, absent: null, covering: null };
    byId.set(id, row);
    return row;
  };
  for (const manager of managers) {
    const self = { user_id: manager.user_id, name: manager.name };
    for (const item of manager.days_off) {
      const row = rowFor(item.id, item.date);
      row.absent = { ...self, points: item.points };
      row.covering ??= { user_id: item.user_id, name: item.name, points: null };
    }
    for (const item of manager.days_covered) {
      const row = rowFor(item.id, item.date);
      row.covering = { ...self, points: item.points };
      row.absent ??= { user_id: item.user_id, name: item.name, points: null };
    }
  }
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}
