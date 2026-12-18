/** Perfect Day shared constants. */

export const MS_PER_SECOND = 1_000;
export const MS_PER_MINUTE = 60_000;
export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = 1_440;

/** A task counts as "soon" when it is due within this many minutes. */
export const SOON_MINUTES = 10;
/** Lists refetch at this pace while a Perfect Day view is mounted. */
export const POLL_MS = 30_000;
/** Every list group but Late shows this many rows, the rest behind "Show all". Late is never cut. */
export const GROUP_ROW_LIMIT = 7;
/** "Next hour" reaches this far ahead of the clock. */
export const NEXT_HOUR_MINUTES = 60;
/** This many rows of one template in one group fold into one bundle row. */
export const BUNDLE_MIN_MEMBERS = 3;
/** The toast's "Snooze 5m". */
export const SNOOZE_MINUTES = 5;
/** The `source_type` of a task somebody filed through "Something happened". */
export const REPORT_SOURCE_TYPE = "report_it";
/** The beep for one task repeats at most this often. */
export const ALERT_REPEAT_MS = 30_000;
/** Beeps in one alert, and the gap between them. */
export const ALERT_BEEPS = 3;
export const ALERT_BEEP_GAP_MS = 350;
/** The document title flips between its normal and alert text at this pace. */
export const TITLE_FLASH_MS = 1_000;
/** Steps whose proof is an image: a camera screenshot or an attached image counts the same. */
export const IMAGE_PROOF_TYPES: readonly string[] = ["camera", "photo", "camera_or_photo"];
/** A reject reason is 3 to 500 characters. */
export const REASON_MIN_LENGTH = 3;
export const REASON_MAX_LENGTH = 500;
/** The permissions Perfect Day roles are judged by (Roles page). */
export const PERMISSION = {
  dataEntry: "data entry",
  approveReports: "approve reports",
  viewOversight: "view perfect day oversight",
  reviewAll: "review all tasks",
} as const;
/** A camera frame saved as proof. */
export const PROOF_JPEG_QUALITY = 0.9;
/** How long capture waits for the high quality layer to arrive. */
export const QUALITY_WAIT_MS = 3_000;
