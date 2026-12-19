/**
 * Course dates. `due_date` is `YYYY-MM-DD` in UTC and the server judges "today
 * or later" in UTC too, so every calculation here is UTC: a local "today" can be
 * refused near midnight. Pure: no React, no clock except the `now` argument.
 *
 * A due date is shown as the plain calendar date it is — never converted to the
 * viewer's time zone (same rule as the Cleaning deadlines). Whether a course is
 * overdue is the server's call (`is_overdue`); `daysUntilDue` is only wording.
 */

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/;

/** Today's date in UTC as `YYYY-MM-DD`. The earliest due date the server accepts. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function utcDayNumber(date: string): number | null {
  const m = DATE_ONLY.exec(date);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? Math.floor(ms / 86_400_000) : null;
}

/** True for a `YYYY-MM-DD` that is a real calendar date. */
export function isValidDateOnly(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return (
    d.getUTCFullYear() === Number(m[1]) &&
    d.getUTCMonth() === Number(m[2]) - 1 &&
    d.getUTCDate() === Number(m[3])
  );
}

/** Is this date before today (UTC)? */
export function isPastDateUtc(date: string, now: Date = new Date()): boolean {
  const day = utcDayNumber(date);
  const today = utcDayNumber(todayUtc(now));
  return day !== null && today !== null && day < today;
}

/** Whole days from today (UTC) to `dueDate`: 0 = today, negative = past. `null` if unreadable. */
export function daysUntilDue(dueDate: string, now: Date = new Date()): number | null {
  const due = utcDayNumber(dueDate);
  const today = utcDayNumber(todayUtc(now));
  return due === null || today === null ? null : due - today;
}

export type DueTone = "overdue" | "today" | "soon" | "later" | "none";

/**
 * How to word a due date. `overdue` follows the server flag; the rest follow the
 * calendar. "soon" is the reminder window (2 days).
 */
export function dueTone(
  dueDate: string | null | undefined,
  isOverdue: boolean,
  now: Date = new Date(),
): { tone: DueTone; days: number | null } {
  if (!dueDate) return { tone: "none", days: null };
  const days = daysUntilDue(dueDate, now);
  if (isOverdue) return { tone: "overdue", days };
  if (days === null) return { tone: "none", days: null };
  if (days <= 0) return { tone: "today", days };
  if (days <= 2) return { tone: "soon", days };
  return { tone: "later", days };
}

/** `2026-12-14` → "Dec 14, 2026" (the UTC calendar date, in the viewer's language). */
export function formatDueDate(
  dueDate: string | null | undefined,
  locale: string = "en",
): string {
  if (!dueDate) return "";
  const m = DATE_ONLY.exec(dueDate);
  if (!m) return dueDate;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  try {
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(d);
  } catch {
    return dueDate;
  }
}

/** An ISO timestamp as a short local date + time ("Dec 7, 2026, 3:19 PM"). */
export function formatTimestamp(
  iso: string | null | undefined,
  locale: string = "en",
): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(d);
  } catch {
    return d.toISOString();
  }
}
