/** "Something happened" picker constants. */

/** "Used recently" looks back this many days (today included). */
export const RECENT_DAYS = 7;
/** At most this many "Used recently" chips. */
export const RECENT_LIMIT = 5;
/** A report with at least this many types spans both columns of the dialog. */
export const WIDE_TYPE_COUNT = 4;
/** The Undo toast stays this long. */
export const UNDO_TOAST_MS = 10_000;
/** Pressing this key anywhere in the picker moves focus to the search box. */
export const SEARCH_KEY = "/";
/** Elements a typed "/" belongs to, so the shortcut leaves them alone. */
export const TYPING_TAGS: readonly string[] = ["INPUT", "TEXTAREA", "SELECT"];
