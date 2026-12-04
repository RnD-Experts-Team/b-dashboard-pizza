"use client";

/*
 * TEMPORARY test page — DELETE after use. Mounts the REAL cleaning-chart page
 * with a faked sign-in and an in-memory cleaningService so the Due → Evaluation
 * link can be exercised without a session or the backend.
 */
import CleaningChartPage from "@/app/[locale]/(dashboard)/dashboard/cleaning-chart/page";
import { cleaningService } from "@/lib/api/services/cleaning.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { todayIso } from "@/lib/hooks/use-cleaning";
import type {
  ChartCell,
  ChartVerdict,
  CleaningFrequency,
  DueItem,
  EvalRow,
  EvaluationGrid,
  PeriodOption,
  PeriodType,
} from "@/types/cleaning.types";

const STORE_ID = 7;
const TASKS: { id: number; name: string; frequency: CleaningFrequency }[] = [
  { id: 1, name: "Floors", frequency: "weekly" },
  { id: 2, name: "Soda cooler", frequency: "daily" },
  { id: 3, name: "Bathrooms", frequency: "daily" },
];

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
};
const parse = (s: string) => new Date(`${s}T12:00:00`);

// Tuesday-start business week around a day, as the real server numbers them.
function weekAround(day: Date, offset = 0): PeriodOption {
  const sinceTue = (day.getDay() + 5) % 7;
  const start = addDays(day, -sinceTue + offset * 7);
  const end = addDays(start, 6);
  return {
    key: `FIX-W${iso(start)}`,
    label: `Fixture week ${iso(start)}`,
    period: 12,
    weekInPeriod: 2 + offset,
    from: iso(start),
    to: iso(end),
  };
}
const today = parse(todayIso());
const WEEKS = [weekAround(today, -1), weekAround(today, 0)];
const CURRENT_WEEK = WEEKS[1];
const weekOf = (date: string) => WEEKS.find((w) => date >= w.from && date <= w.to) ?? CURRENT_WEEK;

// verdicts["date:2026-12-04"][taskId] — in memory only.
const verdicts: Record<string, Record<number, ChartVerdict>> = {};
const key = (type: PeriodType, k: string) => `${type}:${k}`;
// Make the story of the user's screenshot: Floors (weekly) already passed this week.
verdicts[key("week", CURRENT_WEEK.key)] = { 1: "pass" };

const cell = (taskId: number, name: string, verdict: ChartVerdict | null): ChartCell => ({
  taskId,
  name,
  weight: 2,
  baseWeight: 2,
  effectiveWeight: 2,
  allocatedFrom: [],
  verdict,
  note: null,
  photos: [],
  media: [],
  historical: false,
  verdictSource: verdict ? "auditor" : null,
  completionExpected: 1,
  completionFound: 1,
  completionExpectedPeriod: 1,
  completionFoundPeriod: 1,
  completionPct: 100,
  completionStatus: "done",
  completionDone: true,
  completionLate: false,
  lastDoneAt: null,
  doneBy: [],
  evaluable: true,
  autoFailed: false,
  lockReason: null,
});

function buildRow(type: PeriodType, k: string): EvalRow {
  const v = verdicts[key(type, k)] ?? {};
  const forFreq = (f: CleaningFrequency) =>
    TASKS.filter((t) => t.frequency === f).map((t) => cell(t.id, t.name, v[t.id] ?? null));
  return {
    storeId: STORE_ID,
    store: "Fixture Store",
    itemValues: {},
    itemScore: 0,
    chart: {
      daily: forFreq("daily"),
      weekly: forFreq("weekly"),
      monthly: [],
      hourly: [],
    },
    chartScore: 0,
    weightLost: 0,
    absentTasks: [],
    allocations: [],
    completionPct: 100,
    isComplete: false,
    gradedCount: Object.keys(v).length,
    requiredCount: TASKS.length,
    missing: [],
    finalScore: null,
    commitmentPass: true,
    scoreFormula: "average",
    scoreShares: { items: 0, chart: 1 },
    scoreSides: ["chart"],
    itemHasAutoFail: false,
    scoreFrozen: false,
    finalizedAt: null,
    finalizedBy: null,
    completionEnforced: false,
    tasksNotCompleted: 0,
    tasksAutoFailed: 0,
    tasksInPlay: TASKS.length,
  };
}

function buildGrid(type: PeriodType, k: string): EvaluationGrid {
  const w = type === "week" ? WEEKS.find((x) => x.key === k) ?? CURRENT_WEEK : weekOf(k);
  return {
    periodType: type,
    periodKey: k,
    period: {
      key: k,
      year: 2026,
      week: 49,
      period: 12,
      weekInPeriod: 2,
      label: type === "week" ? w.label : k,
      from: type === "week" ? w.from : k,
      to: type === "week" ? w.to : k,
    },
    items: [],
    rows: [buildRow(type, k)],
  };
}

const delay = <T,>(value: T, ms = 450) => new Promise<T>((r) => setTimeout(() => r(value), ms));

const svc = cleaningService as unknown as Record<string, unknown>;
svc.getDue = async (storeId: number, date: string) => {
  const week = weekOf(date);
  const items: DueItem[] = TASKS.map((t) => ({
    taskId: t.id,
    label: t.name,
    description: null,
    frequency: t.frequency,
    weight: 2,
    photoRequired: false,
    period: t.frequency === "weekly" ? [week.from, week.to] : [date, date],
    status: "done",
    doneAt: `${date}T09:00:00+00:00`,
    doneBy: ["Sam"],
    hasPhoto: false,
    photos: [],
    media: [],
    note: null,
    dueTime: null,
    dueAt: null,
    isLate: false,
    hasHistory: true,
    completionsCount: 1,
    startedAtOrBeforePeriod: true,
    completionId: 100 + t.id,
  }));
  return delay({ storeId, date, items, employees: [] }, 250);
};
svc.getPeriods = async (type: PeriodType) => {
  if (type === "week") return { current: CURRENT_WEEK.key, options: [...WEEKS].reverse() };
  const options: PeriodOption[] = Array.from({ length: 15 }, (_, i) => {
    const d = iso(addDays(today, -i));
    return { key: d, label: d, period: 12, weekInPeriod: 2, from: d, to: d };
  });
  return { current: options[0].key, options };
};
// Slow on purpose (900 ms) so a stale-period flash would be visible.
svc.getEvaluations = async (type: PeriodType, k: string) => delay(buildGrid(type, k), 900);
svc.setCell = async (payload: {
  period_type: PeriodType;
  period_key: string;
  cleaning_task_id: number;
  verdict: ChartVerdict | "empty";
}) => {
  const id = key(payload.period_type, payload.period_key);
  verdicts[id] = verdicts[id] ?? {};
  if (payload.verdict === "empty") delete verdicts[id][payload.cleaning_task_id];
  else verdicts[id][payload.cleaning_task_id] = payload.verdict;
  return delay(buildRow(payload.period_type, payload.period_key), 200);
};
svc.listTasks = async () => [];
svc.listFeedback = async () => ({ items: [], unreadCount: 0 });

useAuthStore.setState({
  isAuthenticated: true,
  canAccessRoute: () => true,
  hasAuthRule: () => true,
  hasAnyRole: () => false,
  overviewStores: [{ id: String(STORE_ID), storeId: "0007", name: "Fixture Store" }] as never,
});
useSelectedStoreStore.setState({
  selectedStore: { id: String(STORE_ID), storeId: "0007", name: "Fixture Store" } as never,
});

export default function TmpCleaningCheck() {
  return (
    <div className="mx-auto max-w-5xl p-6">
      <CleaningChartPage />
    </div>
  );
}
