import { addDaysIso, todayIso } from "@/lib/dough-sauce/dates";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Perfect Day dates: calendar days only, as local "YYYY-MM-DD".             */
/*                                                                            */
/*  String math on date-only values (via addDaysIso, a local-midnight         */
/*  constructor), never `new Date("YYYY-MM-DD")`: that parses as UTC and      */
/*  lands on the previous day in every US store.                              */
/* ────────────────────────────────────────────────────────────────────────── */

export { addDaysIso, todayIso };

/** First day of an N-day range that ends on (and includes) `anchor`. */
export function rangeStart(anchor: string, days: number): string {
  return addDaysIso(anchor, -(days - 1));
}

/** Inclusive string comparison, valid because the format is fixed-width. */
export function isoInRange(iso: string, from: string, to: string): boolean {
  return iso >= from && iso <= to;
}

// A calendar day: accepts "2026-12-03", rejects "12/03/2026".
// Tester: https://regex101.com/?flavor=javascript&regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2026-12-03
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

// A date with a time, space-separated: accepts "2026-12-03 09:30", rejects "2026-12-03T09:30".
// Tester: https://regex101.com/?flavor=javascript&regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D+%5Cd%7B2%7D%3A%5Cd%7B2%7D&testString=2026-12-03+09%3A30
const SPACED_DATETIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/;

/** "YYYY-MM-DD" check, for values that come from the URL. */
export function isIsoDate(value: string | null | undefined): value is string {
  return !!value && ISO_DAY.test(value);
}

const DAY_LENGTH = 10;
const PAD = 2;

/** The calendar day of a timestamp, in the viewer's zone. Date-only input passes through. */
export function localDayOf(value: string | null | undefined): string | null {
  if (!value) return null;
  if (ISO_DAY.test(value)) return value;
  const normalised = SPACED_DATETIME.test(value) ? value.replace(" ", "T") : value;
  const d = new Date(normalised);
  if (Number.isNaN(d.getTime())) return value.slice(0, DAY_LENGTH) || null;
  const mm = String(d.getMonth() + 1).padStart(PAD, "0");
  const dd = String(d.getDate()).padStart(PAD, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
