import { MS_PER_MINUTE } from "@/lib/perfect-day/constants";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Store time for "Leave a task": a wall clock in the store's time zone      */
/*  to and from an instant, with Intl only (no date library).                 */
/* ────────────────────────────────────────────────────────────────────────── */

/** A wall clock reading: the day "YYYY-MM-DD" and the time "HH:MM". */
export interface WallClock {
  date: string;
  time: string;
}

const PARTS_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
};
const CHIP_FORMAT: Intl.DateTimeFormatOptions = { weekday: "short", hour: "numeric", minute: "2-digit" };
const ROW_FORMAT: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
const DATE_SPLIT = "-";
const TIME_SPLIT = ":";
const MONTH_OFFSET = 1;

/** The zone when it is one the browser knows, else null (the browser's own time). */
export function safeZone(timeZone: string | null | undefined): string | null {
  if (!timeZone) return null;
  try {
    return new Intl.DateTimeFormat(undefined, { timeZone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** The wall clock of an instant in a zone (null = the browser's zone). */
export function wallClockOf(ms: number, timeZone: string | null): WallClock {
  const parts = new Intl.DateTimeFormat("en-CA", { ...PARTS_FORMAT, timeZone: timeZone ?? undefined }).formatToParts(new Date(ms));
  const at = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? "";
  return { date: `${at("year")}${DATE_SPLIT}${at("month")}${DATE_SPLIT}${at("day")}`, time: `${at("hour")}${TIME_SPLIT}${at("minute")}` };
}

/** A wall clock read as if it were UTC: the number the offset math works on. */
function asUtcMs({ date, time }: WallClock): number {
  const [year, month, day] = date.split(DATE_SPLIT).map(Number);
  const [hour, minute] = time.split(TIME_SPLIT).map(Number);
  return Date.UTC(year, month - MONTH_OFFSET, day, hour, minute);
}

/** The ISO instant at which a zone's wall clock shows this day and time; two passes settle a daylight-saving shift. */
export function wallClockToIso(wall: WallClock, timeZone: string | null): string {
  const target = asUtcMs(wall);
  const offsetAt = (utcMs: number): number => asUtcMs(wallClockOf(utcMs, timeZone)) - Math.floor(utcMs / MS_PER_MINUTE) * MS_PER_MINUTE;
  const first = target - offsetAt(target);
  return new Date(target - offsetAt(first)).toISOString();
}

/** The store's today, "YYYY-MM-DD". */
export function zonedToday(nowMs: number, timeZone: string | null): string {
  return wallClockOf(nowMs, timeZone).date;
}

function format(iso: string, timeZone: string | null, locale: string, options: Intl.DateTimeFormatOptions): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: timeZone ?? undefined }).format(new Date(ms));
}

/** "Tue 10:30 AM": a chip's time. */
export const formatChipTime = (iso: string, timeZone: string | null, locale: string): string => format(iso, timeZone, locale, CHIP_FORMAT);

/** "Tue, Dec 22, 10:30 AM": a row of the list, where the day matters. */
export const formatRowTime = (iso: string, timeZone: string | null, locale: string): string => format(iso, timeZone, locale, ROW_FORMAT);
