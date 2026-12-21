import { isCutoffSupplier, usesDayDue, type TriggerForm } from "@/components/perfect-day-admin/model";
import type { TriggerFrequency, TriggerPreviewOccurrence } from "@/types/perfect-day-admin.types";
import { DAMASCUS_ZONE, cityOf, formatClock, formatDuration } from "./trigger-time";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The plain sentence under "What this trigger does", worded in the reader's */
/*  language from the trigger's own fields and the first occurrence the       */
/*  server computed. Each part is one whole translated message with its       */
/*  placeholders (no fragments glued together); pure, no React.               */
/* ────────────────────────────────────────────────────────────────────────── */

/** `t` of the perfectDayAdmin namespace. */
export type Translate = (key: string, values?: Record<string, string | number>) => string;

export type SentenceRow = Pick<
  TriggerForm,
  | "type"
  | "offset_minutes"
  | "late_after_minutes"
  | "frequency_type"
  | "interval"
  | "week_days"
  | "monthly_pattern"
  | "month_day"
  | "week_of_month"
  | "week_day"
  | "year_month"
  | "due_zone"
  | "repeat_minutes"
  | "supplier"
  | "busy_days"
>;

interface Context {
  row: SentenceRow;
  /** The first occurrence the server computed, if any. */
  first: TriggerPreviewOccurrence | null;
  /** The preview store's IANA zone. */
  zone: string;
  locale: string;
  t: Translate;
  /** pos_limit: the condition already worded ("A task only if Over/short is beyond ±$5.00."); null for other types. */
  limit?: string | null;
}

const P = "triggerPreview.sentence";
/** The stores' business week runs Tuesday to Monday (ISO 2..7, then 1). */
const WEEK_ORDER: readonly number[] = [2, 3, 4, 5, 6, 7, 1];
const MIN_EVERY = 1;
const NO_MINUTES = 0;

const whole = (value: string): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : NO_MINUTES;
};

function directionOf(minutes: number): "at" | "before" | "after" {
  if (minutes === NO_MINUTES) return "at";
  return minutes < NO_MINUTES ? "before" : "after";
}

/** "Tuesday, Friday and Sunday" in the reader's language. */
const listOf = (names: string[], locale: string): string => new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(names);

function calendarWhen({ row, t, locale }: Context): string {
  const every = Math.max(MIN_EVERY, whole(row.interval));
  const days = WEEK_ORDER.filter((d) => row.week_days.includes(d)).map((d) => t(`weekday.${d}`));
  const nthComplete = row.week_of_month !== null && row.week_day !== null;
  const builders: Record<TriggerFrequency, () => string> = {
    daily: () => t(`${P}.daily`, { every }),
    weekly: () => (days.length === 0 ? t(`${P}.noDay`) : t(`${P}.weekly`, { every, days: listOf(days, locale) })),
    monthly: () => {
      if (row.monthly_pattern === "day") return t(`${P}.monthDay`, { every, day: whole(row.month_day) });
      if (!nthComplete) return t(`${P}.noDay`);
      return t(`${P}.monthNth`, { every, nth: row.week_of_month ?? NO_MINUTES, weekday: t(`weekday.${row.week_day ?? NO_MINUTES}`) });
    },
    yearly: () => t(`${P}.yearly`, { every, month: t(`month.${row.year_month ?? NO_MINUTES}`), day: whole(row.month_day) }),
  };
  return builders[row.frequency_type ?? "daily"]();
}

/** What makes the task, as one sentence; null when this type cannot be worded here. */
function whenSentence(ctx: Context): string | null {
  const { row, t, locale } = ctx;
  if (row.type === "sensor_out_of_range") return null;
  if (row.type === "calendar") return calendarWhen(ctx);
  if (row.type === "deposit_day") return t(`${P}.depositDay`);
  if (row.type === "birthday") return t(`${P}.birthday`);
  if (row.type === "supplier_cutoff" && !isCutoffSupplier(row.supplier)) return null;
  const offset = whole(row.offset_minutes);
  return t(`${P}.event.${row.type}`, {
    dir: directionOf(offset),
    span: formatDuration(offset, locale),
    every: formatDuration(whole(row.repeat_minutes), locale),
    family: row.type === "supplier_cutoff" ? t(`cutoffSupplier.${row.supplier}`) : "",
    hasVendor: row.supplier === "" ? "no" : "yes",
    vendor: row.supplier,
  });
}

const dueSentence = ({ row, first, zone, locale, t }: Context): string[] => {
  if (!first) return [];
  const shows = t(`${P}.shows`, { shows: formatClock(first.appears.utc, zone, locale) });
  const inDamascus = usesDayDue(row.type) && row.due_zone === DAMASCUS_ZONE;
  const due = t(`${P}.due`, {
    zone: inDamascus ? "damascus" : "store",
    store: formatClock(first.due.utc, zone, locale),
    dam: formatClock(first.due.utc, DAMASCUS_ZONE, locale),
    city: cityOf(zone),
  });
  return [shows, due];
};

function lateSentence({ row, first, zone, locale, t }: Context): string {
  if (row.late_after_minutes === "") return t(`${P}.late`, { kind: "never", span: "", at: "" });
  const minutes = whole(row.late_after_minutes);
  if (minutes === NO_MINUTES) return t(`${P}.late`, { kind: "now", span: "", at: "" });
  const span = formatDuration(minutes, locale);
  if (!first?.late) return t(`${P}.late`, { kind: "after", span, at: "" });
  return t(`${P}.lateAt`, { span, at: formatClock(first.late.utc, zone, locale) });
}

/**
 * The whole sentence, or null when the editor cannot word the trigger (the caller then shows the
 * server's English sentence).
 */
export function buildSentence(ctx: Context): string | null {
  const when = whenSentence(ctx);
  if (when === null) return null;
  const busy = ctx.row.busy_days === "any" ? [] : [ctx.t(`${P}.busy.${ctx.row.busy_days}`)];
  const limit = ctx.limit ? [ctx.limit] : [];
  return [when, ...limit, ...busy, ...dueSentence(ctx), lateSentence(ctx)].join(" ");
}
