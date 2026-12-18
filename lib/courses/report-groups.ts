import type { ReportPersonRow } from "@/types/courses.types";

/* Pure grouping for the course report charts (no React). The chart cards count
   people; clicking a bar or slice hands the SAME people to the popup, so what is
   drawn and what is listed can never disagree. Cancelled enrollments are never
   part of a report, so they are left out here too. */

export type ChartStatus = "completed" | "in_progress" | "not_started";
export const CHART_STATUSES: readonly ChartStatus[] = ["completed", "in_progress", "not_started"];

/** Colours shared by every chart on the report (the DSPR palette: green, blue, grey). */
export const STATUS_COLORS: Record<ChartStatus, string> = {
  completed: "#00E396",
  in_progress: "#008FFB",
  not_started: "#a1a1aa",
};

export function liveRows(rows: ReportPersonRow[]): ReportPersonRow[] {
  return rows.filter((r) => r.status !== "cancelled");
}

export function byStatus(rows: ReportPersonRow[]): Record<ChartStatus, ReportPersonRow[]> {
  const out: Record<ChartStatus, ReportPersonRow[]> = { completed: [], in_progress: [], not_started: [] };
  for (const r of liveRows(rows)) {
    if (r.status === "completed" || r.status === "in_progress" || r.status === "not_started") out[r.status].push(r);
  }
  return out;
}

export function overdueRows(rows: ReportPersonRow[]): ReportPersonRow[] {
  return liveRows(rows).filter((r) => r.is_overdue);
}

export interface StoreGroup {
  /** Store code, or "" for people with none. */
  code: string;
  rows: ReportPersonRow[];
  byStatus: Record<ChartStatus, ReportPersonRow[]>;
}

/** One group per store: biggest first, then by code, so the order is stable. */
export function byStore(rows: ReportPersonRow[]): StoreGroup[] {
  const map = new Map<string, ReportPersonRow[]>();
  for (const r of liveRows(rows)) {
    const code = r.store_code ?? "";
    const list = map.get(code);
    if (list) list.push(r);
    else map.set(code, [r]);
  }
  return [...map.entries()]
    .map(([code, list]) => ({ code, rows: list, byStatus: byStatus(list) }))
    .sort((a, b) => b.rows.length - a.rows.length || a.code.localeCompare(b.code));
}

export interface ProgressBucket {
  key: string;
  /** Inclusive percent range. */
  from: number;
  to: number;
  rows: ReportPersonRow[];
}

const BUCKETS: readonly { key: string; from: number; to: number }[] = [
  { key: "0", from: 0, to: 0 },
  { key: "1-25", from: 1, to: 25 },
  { key: "26-50", from: 26, to: 50 },
  { key: "51-75", from: 51, to: 75 },
  { key: "76-99", from: 76, to: 99 },
  { key: "100", from: 100, to: 100 },
];

/** How far along people are, in six steps. */
export function byProgress(rows: ReportPersonRow[]): ProgressBucket[] {
  const out: ProgressBucket[] = BUCKETS.map((b) => ({ ...b, rows: [] }));
  for (const r of liveRows(rows)) {
    const p = Math.max(0, Math.min(100, Math.round(r.progress_percent)));
    out.find((b) => p >= b.from && p <= b.to)?.rows.push(r);
  }
  return out;
}

export function matchesPerson(row: ReportPersonRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${row.user.name} ${row.user.email}`.toLowerCase().includes(q);
}
