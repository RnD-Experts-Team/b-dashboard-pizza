/**
 * Fiscal periods and plain dates for the KPI pages.
 *
 * `week_start` and `date` are calendar days, not moments: they are read piece by
 * piece and never handed to `new Date("YYYY-MM-DD")`, which would shift them a day
 * for anyone west of UTC. Only the `*_at` fields are moments (UTC).
 *
 * The weeks INSIDE a period come from the API's `weeks`, because the KPI
 * Specialist can change them by hand. The fiscal calendar only answers "which
 * period is it today" and "what dates does a period normally cover".
 */
import { PERIODS_PER_YEAR, WEEKS_PER_PERIOD, fiscalPeriodRange, fiscalWeekOf } from "@/lib/calendar/fiscal";
import type { KpiWeek } from "@/types/kpi.types";

/** A `type`, not an interface, so it can be handed to a translation as its values. */
export type PeriodRef = {
  year: number;
  period: number;
};

/** The KPI has no reason to look further back than this many fiscal years. */
const YEARS_BACK = 2;

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-10-13" as a Date at local midnight, or null when it isn't a real day. */
export function parseDay(value: string | null | undefined): Date | null {
  const match = DAY_RE.exec(value ?? "");
  if (!match) return null;
  const [year, month, dayOfMonth] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, dayOfMonth);
  return date.getMonth() === month - 1 && date.getDate() === dayOfMonth ? date : null;
}

export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDaysTo(value: string, days: number): string {
  const date = parseDay(value);
  if (!date) return value;
  return dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));
}

export function currentPeriod(today: Date = new Date()): PeriodRef {
  const { year, period } = fiscalWeekOf(today);
  return { year, period };
}

/** The period a week NORMALLY belongs to. A hand-moved week can be in another one. */
export function usualPeriodOf(weekStart: string): PeriodRef | null {
  const date = parseDay(weekStart);
  return date ? currentPeriod(date) : null;
}

const toIndex = ({ year, period }: PeriodRef) => year * PERIODS_PER_YEAR + (period - 1);

const fromIndex = (index: number): PeriodRef => ({
  year: Math.floor(index / PERIODS_PER_YEAR),
  period: (index % PERIODS_PER_YEAR) + 1,
});

export const samePeriod = (a: PeriodRef | null, b: PeriodRef | null): boolean =>
  !!a && !!b && a.year === b.year && a.period === b.period;

export const comparePeriods = (a: PeriodRef, b: PeriodRef): number => toIndex(a) - toIndex(b);

export const stepPeriod = (ref: PeriodRef, by: number): PeriodRef => fromIndex(toIndex(ref) + by);

export const periodKey = ({ year, period }: PeriodRef): string => `${year}-${period}`;

/** First and last day a period normally covers. */
export function usualRange(ref: PeriodRef): { from: string; to: string } {
  const { start, end } = fiscalPeriodRange(ref.year, ref.period);
  return { from: dayKey(start), to: dayKey(end) };
}

/** The dates to print for a period: its real weeks once loaded, the fiscal calendar until then. */
export function shownRange(ref: PeriodRef, weeks: KpiWeek[] | null | undefined): { from: string; to: string } {
  const first = weeks?.[0];
  const last = weeks?.[weeks.length - 1];
  if (!first || !last) return usualRange(ref);
  return { from: first.week_start, to: last.week_end || addDaysTo(last.week_start, 6) };
}

/** A week that isn't over is either running or still to come: only the first may be called running. */
export const hasBegun = (week: Pick<KpiWeek, "week_start" | "is_over">, today: string = dayKey(new Date())): boolean =>
  week.is_over || week.week_start <= today;

export interface PeriodBounds {
  min: PeriodRef;
  max: PeriodRef;
}

/** `ahead` = how many periods after today's may be opened (Setup prepares the next one). */
export function periodBounds(ahead = 0, today: Date = new Date()): PeriodBounds {
  const now = currentPeriod(today);
  return { min: { year: now.year - YEARS_BACK, period: 1 }, max: stepPeriod(now, ahead) };
}

/** Every period that may be opened, newest first. */
export function listPeriods({ min, max }: PeriodBounds): PeriodRef[] {
  const out: PeriodRef[] = [];
  for (let index = toIndex(max); index >= toIndex(min); index--) out.push(fromIndex(index));
  return out;
}

/** `?year=2026&period=11` from the URL, or null when it is missing or out of range. */
export function parsePeriod(year: string | null, period: string | null, bounds: PeriodBounds): PeriodRef | null {
  if (!/^\d{4}$/.test(year ?? "") || !/^\d{1,2}$/.test(period ?? "")) return null;
  const ref = { year: Number(year), period: Number(period) };
  if (ref.period < 1 || ref.period > PERIODS_PER_YEAR) return null;
  if (comparePeriods(ref, bounds.min) < 0 || comparePeriods(ref, bounds.max) > 0) return null;
  return ref;
}

/** The four Tuesdays a period normally has. */
export function usualWeeks(ref: PeriodRef): string[] {
  const { from } = usualRange(ref);
  return Array.from({ length: WEEKS_PER_PERIOD }, (_, i) => addDaysTo(from, i * 7));
}

export interface WeekChoice {
  week_start: string;
  /** The period the week normally sits in, when that is not the one being edited. */
  from: PeriodRef | null;
}

/**
 * Weeks that can be added to a period in Setup: the ones around it that it doesn't
 * hold yet. Adding a week takes it out of the period that has it now.
 */
export function addableWeeks(ref: PeriodRef, taken: readonly string[], around = 1): WeekChoice[] {
  const has = new Set(taken);
  const out: WeekChoice[] = [];
  for (let offset = -around; offset <= around; offset++) {
    const other = stepPeriod(ref, offset);
    for (const week_start of usualWeeks(other)) {
      if (!has.has(week_start)) out.push({ week_start, from: offset === 0 ? null : other });
    }
  }
  return out;
}
