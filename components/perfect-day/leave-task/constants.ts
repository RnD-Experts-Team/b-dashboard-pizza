import { MS_PER_MINUTE } from "@/lib/perfect-day/constants";
import type { HandoverStoreTimes } from "@/types/perfect-day.types";

/** The longest title Data accepts. */
export const TITLE_MAX = 200;
/** Data refuses an "appears at" more than this far in the past. */
export const PAST_GRACE_MS = 5 * MS_PER_MINUTE;
/** The Select value of "Whole store" (a manager's value is the user id). */
export const WHOLE_STORE = "store";
/** Rows the details box shows before it grows. */
export const DETAILS_MIN_ROWS = 3;
/** Picture files only: the camera and the library. */
export const PHOTO_ACCEPT = "image/*";
/** The smallest touch target of a control in the dialog and the panel. */
export const TOUCH_TARGET = "min-h-10";

/** The quick times, in the order they are offered. Each is a key of what Data answers about the store. */
export const CHIP_ORDER = ["next_opening", "tonight_close", "tomorrow_opening"] as const satisfies readonly (keyof HandoverStoreTimes)[];
export type ChipKey = (typeof CHIP_ORDER)[number];

/** The chip the person picked, or "pick": a day and a time typed by hand. */
export type WhenChoice = ChipKey | "pick";

/** The two tabs of the dialog and the view. */
export type LeaveTab = "leave" | "mine";
