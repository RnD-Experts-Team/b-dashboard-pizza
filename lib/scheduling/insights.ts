/**
 * The staffing guide's maths: which weeks to look at, and how the two history
 * feeds (sales from LC_PIZZA_DATA, people on the clock from OperationsPizza)
 * become one payload.
 *
 * Pure and dependency-free on purpose. The Next route uses it on the server,
 * and it is small enough to check by hand with Node.
 *
 * Both feeds already speak "store-local hour of the business day" with the
 * small hours after midnight on the previous date, so they join on
 * weekday + hour with no conversion.
 */

import type {
  InsightAnomaly,
  InsightDay,
  InsightHour,
  InsightPair,
  InsightStat,
  SchedulingInsights,
} from "@/types/scheduling.types";

/* ── The weeks ──────────────────────────────────────────────────────────────────── */

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
/** Last year's matching week: 52 whole weeks back, so every weekday lines up. */
const YEAR_BACK_DAYS = 364;

function toUtc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addIsoDays(iso: string, days: number): string {
  return fromUtc(toUtc(iso) + days * DAY_MS);
}

/**
 * The anchor the history looks back from: the EARLIER of the week on screen and
 * the current week.
 *
 *  - planning a future week  -> the last finished weeks (nothing newer exists);
 *  - looking at an old week  -> the weeks before it, what was known back then.
 *
 * `weekStart` must be a true week start (the grid's `week.start`), which is
 * what keeps every week aligned to whole business weeks.
 */
export function insightsAnchor(weekStart: string, today: string): string {
  const daysSince = Math.round((toUtc(today) - toUtc(weekStart)) / DAY_MS);
  const currentWeekStart = addIsoDays(weekStart, WEEK_DAYS * Math.floor(daysSince / WEEK_DAYS));
  return weekStart <= currentWeekStart ? weekStart : currentWeekStart;
}

/** How many complete weeks before the anchor a manager can pick from. */
export const RECENT_WEEKS = 12;

/** The weeks averaged unless the manager chooses others: the last four. */
const DEFAULT_RECENT_WEEKS = 4;
const DEFAULT_RECENT = Array.from({ length: DEFAULT_RECENT_WEEKS }, (_, i) => i + 1);

/** The start of each of the last `count` complete weeks before the anchor, most recent first. */
export function recentWeekStarts(weekStart: string, today: string, count = RECENT_WEEKS): string[] {
  const anchor = insightsAnchor(weekStart, today);
  return Array.from({ length: count }, (_, i) => addIsoDays(anchor, -WEEK_DAYS * (i + 1)));
}

/** Last year's matching week: 364 days (52 weeks) back, so every weekday lines up. */
export function lastYearWeekStart(weekStart: string): string {
  return addIsoDays(weekStart, -YEAR_BACK_DAYS);
}

/** Last year's week, or the one either side of it, as a start date. */
export type LastYearOffset = -1 | 0 | 1;
export const LAST_YEAR_OFFSETS: readonly LastYearOffset[] = [-1, 0, 1];

/**
 * Which weeks are averaged, as OFFSETS rather than dates, so the choice follows
 * the week on screen: `recent` counts weeks back from the anchor (1 = the week
 * before it, up to 12), `lastYear` is the week either side of last year's
 * matching one (0 = that week).
 */
export interface InsightSelection {
  recent: number[];
  lastYear: LastYearOffset[];
}

export const DEFAULT_INSIGHT_SELECTION: InsightSelection = { recent: DEFAULT_RECENT, lastYear: [] };

export function isDefaultSelection(s: InsightSelection): boolean {
  return (
    s.lastYear.length === 0 &&
    s.recent.length === DEFAULT_RECENT.length &&
    DEFAULT_RECENT.every((n) => s.recent.includes(n))
  );
}

/** A stored or typed-in selection made safe: known offsets only, never empty. */
export function normalizeSelection(raw: unknown): InsightSelection {
  const input = (raw ?? {}) as { recent?: unknown; lastYear?: unknown };
  const recent = Array.isArray(input.recent)
    ? [...new Set(input.recent.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= RECENT_WEEKS))]
    : [];
  const lastYear = Array.isArray(input.lastYear)
    ? [...new Set(input.lastYear.filter((n): n is LastYearOffset => LAST_YEAR_OFFSETS.includes(n as LastYearOffset)))]
    : [];
  if (recent.length === 0 && lastYear.length === 0) return DEFAULT_INSIGHT_SELECTION;
  return { recent: recent.sort((a, b) => a - b), lastYear: lastYear.sort((a, b) => a - b) };
}

/** The week starts a selection means for the week on screen, oldest first. */
export function selectedWeekStarts(
  selection: InsightSelection,
  weekStart: string,
  today: string,
): string[] {
  const anchor = insightsAnchor(weekStart, today);
  const lastYear = lastYearWeekStart(weekStart);
  const starts = [
    ...selection.recent.map((n) => addIsoDays(anchor, -WEEK_DAYS * n)),
    ...selection.lastYear.map((n) => addIsoDays(lastYear, WEEK_DAYS * n)),
  ];
  return [...new Set(starts)].sort();
}

/** One row of the picker. */
export interface WeekOption {
  start: string;
  /** The week's last day. */
  end: string;
}

export function recentWeekOptions(weekStart: string, today: string): (WeekOption & { offset: number })[] {
  return recentWeekStarts(weekStart, today).map((start, i) => ({
    offset: i + 1,
    start,
    end: addIsoDays(start, WEEK_DAYS - 1),
  }));
}

export function lastYearWeekOptions(weekStart: string): (WeekOption & { offset: LastYearOffset })[] {
  const centre = lastYearWeekStart(weekStart);
  return LAST_YEAR_OFFSETS.map((offset) => {
    const start = addIsoDays(centre, WEEK_DAYS * offset);
    return { offset, start, end: addIsoDays(start, WEEK_DAYS - 1) };
  });
}

/** Whether `week` is one of last year's three weeks around the one on screen. */
export function isLastYearWeek(weekStart: string, week: string): boolean {
  const centre = toUtc(lastYearWeekStart(weekStart));
  return Math.abs(toUtc(week) - centre) <= WEEK_DAYS * DAY_MS;
}

/* ── Raw feed shapes (snake_case, as the two services send them) ─────────── */

interface RawPair {
  avg: number;
  typical: number;
}

interface RawStat extends RawPair {
  low?: number;
  high?: number;
  samples?: number;
  typical_samples?: number;
  volatile?: boolean;
}

interface RawAnomaly {
  date: string;
  weekday: number;
  hour: number | null;
  metric: string;
  kind: "spike" | "dip";
  value: number;
  usual: number;
  ratio: number;
}

interface RawSalesHour {
  hour: number;
  sales: RawStat;
  orders: RawStat;
  delivery_sales?: RawPair;
  carryout_sales?: RawPair;
  drive_thru_sales?: RawPair;
  digital_sales?: RawPair;
}

interface RawSalesDay {
  weekday: number;
  name: string;
  days_sampled: number;
  dates: string[];
  skipped_dates: string[];
  daily: {
    sales: RawStat;
    orders: RawStat;
    customers?: RawPair;
    avg_ticket?: RawPair;
  };
  hours: RawSalesHour[];
}

export interface RawSalesInsights {
  weekdays: RawSalesDay[];
  anomalies: RawAnomaly[];
}

interface RawStaffingHour {
  hour: number;
  headcount: RawStat;
  scheduled_headcount?: RawPair;
  by_job?: Record<string, number>;
}

interface RawStaffingDay {
  weekday: number;
  name: string;
  days_sampled: number;
  dates: string[];
  skipped_dates: string[];
  daily: {
    labor_hours: RawStat;
    labor_cost?: RawPair;
    employees_worked?: RawPair;
  };
  hours: RawStaffingHour[];
}

export interface RawStaffingInsights {
  store?: { business_day_cutoff?: number };
  weekdays: RawStaffingDay[];
  anomalies: RawAnomaly[];
}

/* ── Merge ──────────────────────────────────────────────────────────────── */

const DEFAULT_CUTOFF = 5;
const DEFAULT_WEEK_ORDER = [2, 3, 4, 5, 6, 0, 1];

const stat = (s: RawStat | undefined): InsightStat | null =>
  s
    ? {
        avg: s.avg,
        typical: s.typical,
        low: s.low ?? s.avg,
        high: s.high ?? s.avg,
        samples: s.samples ?? 0,
        typicalSamples: s.typical_samples ?? 0,
        volatile: Boolean(s.volatile),
      }
    : null;

const pair = (p: RawPair | undefined): InsightPair | null =>
  p ? { avg: p.avg, typical: p.typical } : null;

function ratio(top: number | undefined, bottom: number | undefined): number | null {
  if (top === undefined || bottom === undefined || bottom <= 0) return null;
  return top / bottom;
}

function ratioPair(
  top: InsightPair | null | undefined,
  bottom: InsightPair | null | undefined,
): InsightPair | null {
  const avg = ratio(top?.avg, bottom?.avg);
  const typical = ratio(top?.typical, bottom?.typical);
  return avg === null || typical === null ? null : { avg, typical };
}

/** Position of an hour within the business day, which starts at the cutoff. */
export function businessHourIndex(hour: number, cutoff: number): number {
  return (hour - cutoff + 24) % 24;
}

/**
 * One payload from the two feeds. Either may be null (that service failed or
 * is unavailable) and the guide still renders from the other.
 */
export function mergeInsights(
  sales: RawSalesInsights | null,
  staffing: RawStaffingInsights | null,
  weeks: string[],
  /** Last year's matching week, from the sales feed alone; null when that call failed. */
  lastYearSales: RawSalesInsights | null,
  lastYearStart: string,
): SchedulingInsights {
  const cutoff = staffing?.store?.business_day_cutoff ?? DEFAULT_CUTOFF;

  const salesByDay = new Map((sales?.weekdays ?? []).map((d) => [d.weekday, d]));
  const staffByDay = new Map((staffing?.weekdays ?? []).map((d) => [d.weekday, d]));

  // The store's own week order comes from whichever feed has it; both list
  // weekdays in that order.
  const order = (staffing?.weekdays ?? sales?.weekdays ?? []).map((d) => d.weekday);
  const weekdayOrder = order.length === WEEK_DAYS ? order : DEFAULT_WEEK_ORDER;

  const weekdays: InsightDay[] = weekdayOrder.map((weekday) => {
    const s = salesByDay.get(weekday);
    const p = staffByDay.get(weekday);

    const salesHours = new Map((s?.hours ?? []).map((h) => [h.hour, h]));
    const staffHours = new Map((p?.hours ?? []).map((h) => [h.hour, h]));
    const hourSet = new Set<number>([...salesHours.keys(), ...staffHours.keys()]);

    const hours: InsightHour[] = [...hourSet]
      .sort((a, b) => businessHourIndex(a, cutoff) - businessHourIndex(b, cutoff))
      .map((hour) => {
        const sh = salesHours.get(hour);
        const ph = staffHours.get(hour);

        const salesStat = stat(sh?.sales);
        const headcount = stat(ph?.headcount);
        const scheduled = ph?.scheduled_headcount?.avg ?? null;

        return {
          hour,
          sales: salesStat,
          orders: stat(sh?.orders),
          headcount,
          scheduled,
          byJob: ph?.by_job ?? {},
          splh: ratioPair(salesStat, headcount),
          salesPerScheduled: scheduled && salesStat ? ratio(salesStat.avg, scheduled) : null,
          channels: sh
            ? {
                delivery: pair(sh.delivery_sales) ?? { avg: 0, typical: 0 },
                carryout: pair(sh.carryout_sales) ?? { avg: 0, typical: 0 },
                driveThru: pair(sh.drive_thru_sales) ?? { avg: 0, typical: 0 },
                digital: pair(sh.digital_sales) ?? { avg: 0, typical: 0 },
              }
            : null,
        };
      });

    const daySales = stat(s?.daily.sales);
    const laborCost = pair(p?.daily.labor_cost);

    return {
      weekday,
      name: s?.name ?? p?.name ?? "",
      daysSampled: { sales: s?.days_sampled ?? 0, staffing: p?.days_sampled ?? 0 },
      weeksInWindow: Math.max(
        (s?.dates.length ?? 0) + (s?.skipped_dates.length ?? 0),
        (p?.dates.length ?? 0) + (p?.skipped_dates.length ?? 0),
      ),
      dates: s?.dates ?? p?.dates ?? [],
      skippedDates: s?.skipped_dates ?? p?.skipped_dates ?? [],
      daily: {
        sales: daySales,
        orders: stat(s?.daily.orders),
        customers: pair(s?.daily.customers),
        avgTicket: pair(s?.daily.avg_ticket),
        laborHours: stat(p?.daily.labor_hours),
        laborCost,
        employeesWorked: pair(p?.daily.employees_worked),
        laborPct: ratioPair(laborCost, daySales),
      },
      hours,
    };
  });

  return {
    weeks,
    lastYear: mergeLastYear(lastYearSales, lastYearStart, weekdayOrder),
    sources: { sales: sales ? "ok" : "error", staffing: staffing ? "ok" : "error" },
    businessDayCutoff: cutoff,
    weekdays,
    anomalies: mergeAnomalies(sales?.anomalies ?? [], staffing?.anomalies ?? []),
  };
}

/**
 * Last year's one week: each weekday's sales, dated. Each date comes from the
 * weekday itself, not its position in the feed: the sales feed lists its own
 * (Tuesday-first) order, which need not be the store's.
 */
function mergeLastYear(
  raw: RawSalesInsights | null,
  weekStart: string,
  weekdayOrder: number[],
): SchedulingInsights["lastYear"] {
  if (!raw) return null;
  const byDay = new Map(raw.weekdays.map((d) => [d.weekday, d]));
  const firstWeekday = new Date(toUtc(weekStart)).getUTCDay();

  return {
    weekStart,
    days: weekdayOrder.map((weekday) => {
      const day = byDay.get(weekday);
      return {
        weekday,
        date: addIsoDays(weekStart, (weekday - firstWeekday + WEEK_DAYS) % WEEK_DAYS),
        sales: day && day.days_sampled > 0 ? day.daily.sales.avg : null,
      };
    }),
  };
}

/**
 * One list, newest first. A sales finding and a staffing finding on the same
 * date and hour are one story ("busy, and staffed up for it"), so the staffing
 * one is folded into the sales one rather than listed twice.
 */
export function mergeAnomalies(
  salesFindings: RawAnomaly[],
  staffingFindings: RawAnomaly[],
): InsightAnomaly[] {
  const key = (a: RawAnomaly) => `${a.date}|${a.hour ?? "day"}`;
  const salesMetric = (a: RawAnomaly) => a.metric === "sales" || a.metric === "daily_sales";

  const staffingByKey = new Map(staffingFindings.map((a) => [key(a), a]));
  const salesKeys = new Set(salesFindings.filter(salesMetric).map(key));

  const out: InsightAnomaly[] = [];

  for (const a of salesFindings) {
    const linked = staffingByKey.get(key(a));
    out.push({
      date: a.date,
      weekday: a.weekday,
      hour: a.hour,
      metric: a.metric as InsightAnomaly["metric"],
      kind: a.kind,
      value: a.value,
      usual: a.usual,
      ratio: a.ratio,
      ...(linked ? { staffing: { kind: linked.kind, value: linked.value, usual: linked.usual } } : {}),
    });
  }

  for (const a of staffingFindings) {
    if (salesKeys.has(key(a))) continue;
    out.push({
      date: a.date,
      weekday: a.weekday,
      hour: a.hour,
      metric: a.metric as InsightAnomaly["metric"],
      kind: a.kind,
      value: a.value,
      usual: a.usual,
      ratio: a.ratio,
    });
  }

  return out.sort(
    (x, y) => y.date.localeCompare(x.date) || (x.hour ?? -1) - (y.hour ?? -1),
  );
}
