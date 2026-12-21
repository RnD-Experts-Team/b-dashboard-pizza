import type { TriggerType } from "@/types/perfect-day-admin.types";
import { usesDayDue } from "./model";

/* ────────────────────────────────────────────────────────────────────────── */
/*  What the Triggers tab knows about each trigger type: the groups of the    */
/*  type picker and which timing rows a type has. Pure, no React.             */
/* ────────────────────────────────────────────────────────────────────────── */

export type TypeGroupKey = "schedule" | "store" | "data" | "people";

/** The picker's groups, in order; every selectable type is in exactly one. */
export const TYPE_GROUPS: ReadonlyArray<{ key: TypeGroupKey; types: readonly TriggerType[] }> = [
  { key: "schedule", types: ["calendar", "deposit_day", "interval"] },
  { key: "store", types: ["store_open", "store_close", "shift_start", "shift_end", "clock_out", "birthday"] },
  { key: "data", types: ["pos_ready", "pos_limit", "order_delivery", "supplier_cutoff"] },
  { key: "people", types: ["report_it", "follow_up"] },
];

/** Not connected yet: shown in the picker, disabled, with its reason in words. */
export const UNAVAILABLE_TYPE: TriggerType = "sensor_out_of_range";

/** Every type of the picker, in the order the table of meanings lists them. */
export const ALL_TYPES: readonly TriggerType[] = [...TYPE_GROUPS.flatMap((g) => g.types), UNAVAILABLE_TYPE];

/** Types whose timing is not set here: the store's screen or another task decides it (or nothing is made yet). */
const TIMELESS_TYPES: readonly TriggerType[] = ["report_it", "follow_up", UNAVAILABLE_TYPE];

/** Types due a number of minutes before or after an event (open, close, a shift, a delivery…). */
export const usesEventOffset = (type: TriggerType): boolean => !usesDayDue(type) && !TIMELESS_TYPES.includes(type);

/** Types that have a "Shows" and a "Due" moment of their own to set. */
export const hasOwnTiming = (type: TriggerType): boolean => !TIMELESS_TYPES.includes(type);

/** Types that run only on dates (busy days and the run window apply); a person's report or a follow-up has no date. */
export const usesBusyDays = (type: TriggerType): boolean => hasOwnTiming(type);

/** Longest "N days later" the engine accepts for a due day. */
export const MAX_DUE_DAY_OFFSET = 7;
