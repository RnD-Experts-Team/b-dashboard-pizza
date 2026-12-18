import { usesDayDue, type TriggerForm } from "@/components/perfect-day-admin/model";
import type { TriggerPreview, TriggerPreviewWarning } from "@/types/perfect-day-admin.types";
import type { Translate } from "./trigger-sentence";
import { DAMASCUS_ZONE, formatClock } from "./trigger-time";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Warnings of the trigger preview, worded in the reader's language as       */
/*  "what + why + fix". The server names a problem by `code`; the editor      */
/*  words the codes it knows and falls back to the server's own message for   */
/*  any other. A few checks that need no server are made on the form itself.  */
/* ────────────────────────────────────────────────────────────────────────── */

export interface WarningText {
  /** A stable key for the list. */
  key: string;
  what: string;
  why: string;
  fix: string;
}

const W = "triggerPreview.warn";
const MINUTES_PER_DAY = 1440;
/** The shortest month has 28 days: a later day is skipped by some months. */
const SHORTEST_MONTH_DAYS = 28;
/** Stands for "never late" in a comparison with minutes. */
const NEVER_LATE = -1;

interface WordingContext {
  row: Pick<TriggerForm, "supplier">;
  preview: TriggerPreview;
  locale: string;
  t: Translate;
}

const storeLabel = (preview: TriggerPreview): string => preview.store.name || preview.store.store_id;

/** The first shown row that is due before it appears: what a "born late" warning is about. */
function bornLateRow(preview: TriggerPreview) {
  return preview.occurrences.find((o) => Date.parse(o.due.utc) < Date.parse(o.appears.utc));
}

/** One server warning in words, or the server's own message when its code is not one the editor knows. */
export function wordServerWarning(w: TriggerPreviewWarning, ctx: WordingContext): WarningText {
  const { preview, locale, t, row } = ctx;
  const zone = preview.store.timezone;
  const born = bornLateRow(preview);
  const known: Record<string, Record<string, string | number> | null> = {
    no_timezone: { store: storeLabel(preview) },
    store_not_in_trigger: { store: storeLabel(preview) },
    no_hours: { store: storeLabel(preview) },
    no_deposit_weekday: { store: storeLabel(preview) },
    no_supplier_schedule: { store: storeLabel(preview), family: row.supplier === "" ? "" : t(`cutoffSupplier.${row.supplier}`) },
    inactive: {},
    feed_unreachable: {},
    nothing_ahead: { store: storeLabel(preview) },
    born_late: born
      ? { due: formatClock(born.due.utc, zone, locale), shows: formatClock(born.appears.utc, zone, locale) }
      : null,
  };
  const values = known[w.code];
  if (!values) return { key: w.code, what: w.message, why: "", fix: "" };
  return { key: w.code, what: t(`${W}.${w.code}.what`, values), why: t(`${W}.${w.code}.why`, values), fix: t(`${W}.${w.code}.fix`, values) };
}

/** Problems visible from the form alone, so they show before (and without) the server's answer. */
export function formWarnings(row: TriggerForm, t: Translate): WarningText[] {
  const late = row.late_after_minutes === "" ? NEVER_LATE : Number(row.late_after_minutes);
  const day = Number(row.month_day);
  const checks: Array<[boolean, string, Record<string, string | number>]> = [
    [late >= MINUTES_PER_DAY, "neverLate", {}],
    [row.type === "calendar" && row.frequency_type === "monthly" && row.monthly_pattern === "day" && day > SHORTEST_MONTH_DAYS, "shortMonths", { day }],
    [row.type === "calendar" && row.frequency_type === "weekly" && row.week_days.length === 0, "noWeekday", {}],
    [usesDayDue(row.type) && row.due_zone === DAMASCUS_ZONE, "damascusClock", {}],
  ];
  return checks
    .filter(([on]) => on)
    .map(([, code, values]) => ({
      key: `form-${code}`,
      what: t(`${W}.form.${code}.what`, values),
      why: t(`${W}.form.${code}.why`, values),
      fix: t(`${W}.form.${code}.fix`, values),
    }));
}
