/* ────────────────────────────────────────────────────────────────────────── */
/*  Trigger preview: reading the server's instants on a clock and measuring   */
/*  spans, pure (no React). Times are UTC instants; a clock is an IANA zone.  */
/* ────────────────────────────────────────────────────────────────────────── */

export const DAMASCUS_ZONE = "Asia/Damascus";

export const MS_PER_MINUTE = 60_000;
export const MS_PER_DAY = 86_400_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
const MONTH_OFFSET = 1;
const DATE_PARTS = 3;
const FIRST_PART = 0;
const DATE_LENGTH = 10;

type Parts = Record<"year" | "month" | "day" | "hour" | "minute", number>;

/** An instant's wall-clock fields in a zone. */
function partsIn(ms: number, zone: string): Parts {
  const fields = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const pick = (type: string): number => Number(fields.find((f) => f.type === type)?.value ?? FIRST_PART);
  return { year: pick("year"), month: pick("month"), day: pick("day"), hour: pick("hour"), minute: pick("minute") };
}

/** How far a zone's wall clock is ahead of UTC at an instant, in ms. */
function offsetAt(ms: number, zone: string): number {
  const p = partsIn(ms, zone);
  return Date.UTC(p.year, p.month - MONTH_OFFSET, p.day, p.hour, p.minute) - Math.floor(ms / MS_PER_MINUTE) * MS_PER_MINUTE;
}

/** The instant at which a zone's clock reads the given date and time (two passes settle a daylight-saving jump). */
export function instantAt(date: string, hour: number, minute: number, zone: string): number {
  const [year, month, day] = date.split("-").map(Number).slice(FIRST_PART, DATE_PARTS);
  const wall = Date.UTC(year, month - MONTH_OFFSET, day, hour, minute);
  const first = wall - offsetAt(wall, zone);
  return wall - offsetAt(first, zone);
}

/** The instant a store's business day starts (00:00 on its own clock). */
export const dayStart = (date: string, zone: string): number => instantAt(date, FIRST_PART, FIRST_PART, zone);

/** The date YYYY-MM-DD a number of days after another (calendar days, no clocks involved). */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - MONTH_OFFSET, day + days)).toISOString().slice(FIRST_PART, DATE_LENGTH);
}

/** "Fri 7:00 PM": an instant on a zone's clock, in the reader's language. */
export function formatClock(utc: string | number, zone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(utc));
}

/** "7:00 PM": the time of day alone. */
export function formatTimeOnly(utc: string | number, zone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(new Date(utc));
}

/** "Fri, Dec 19": a business date (a plain calendar date, so read on UTC). */
export function formatDate(date: string, locale: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(
    new Date(Date.UTC(year, month - MONTH_OFFSET, day)),
  );
}

type DurationUnit = "minute" | "hour" | "day";

/** A whole number of minutes in its biggest even unit: 120 → 2 hours, 90 → 90 minutes. */
export function durationParts(minutes: number): { value: number; unit: DurationUnit } {
  const abs = Math.abs(minutes);
  if (abs > FIRST_PART && abs % MINUTES_PER_DAY === FIRST_PART) return { value: abs / MINUTES_PER_DAY, unit: "day" };
  if (abs > FIRST_PART && abs % MINUTES_PER_HOUR === FIRST_PART) return { value: abs / MINUTES_PER_HOUR, unit: "hour" };
  return { value: abs, unit: "minute" };
}

/** "2 hours", "90 minutes", "3 days" in the reader's language. */
export function formatDuration(minutes: number, locale: string): string {
  const { value, unit } = durationParts(minutes);
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(value);
}

/** "New York" from "America/New_York". */
export const cityOf = (zone: string): string => (zone.split("/").pop() ?? zone).split("_").join(" ");
