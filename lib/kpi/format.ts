/** Printing numbers and dates. Up to 2 decimals as sent; nothing is computed. */
import { parseDay } from "./periods";

const MINUS = "\u2212";
/** Invisible. Without it Arabic text moves the sign to the wrong side: "10.5−". */
const LTR_MARK = "\u200E";
const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export const NO_NUMBER = "—";

/** 63 → "63", -10.5 → "−10.5", null → "—" (never 0). */
export function points(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_NUMBER;
  return value < 0 ? `${LTR_MARK}${MINUS}${NUMBER.format(Math.abs(value))}` : NUMBER.format(value);
}

/** The same with a plus sign on gains: "+10.5", "−10.5", "0". */
export function signedPoints(value: number | null | undefined): string {
  return typeof value === "number" && value > 0 ? `${LTR_MARK}+${points(value)}` : points(value);
}

const tagFor = (locale: string) => (locale === "ar" ? "ar-u-nu-latn" : "en-US");

export function shortDay(value: string, locale: string): string {
  const date = parseDay(value);
  return date ? new Intl.DateTimeFormat(tagFor(locale), { month: "short", day: "numeric" }).format(date) : value;
}

export function weekdayDay(value: string, locale: string): string {
  const date = parseDay(value);
  return date ? new Intl.DateTimeFormat(tagFor(locale), { weekday: "short", month: "short", day: "numeric" }).format(date) : value;
}

/** A `*_at` moment (UTC) in the reader's own time zone. */
export function momentDay(value: string | null, locale: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(tagFor(locale), { month: "short", day: "numeric", year: "numeric" }).format(date);
}

/** A width for a bar, always between 0 and 100. */
export function share(value: number | null, max: number | null): number {
  if (value === null || !max || max <= 0) return 0;
  return Math.min(100, Math.max(0, (value / max) * 100));
}
