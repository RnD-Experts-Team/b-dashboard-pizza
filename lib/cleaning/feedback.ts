import { differenceInCalendarDays, format } from "date-fns";
import { parseDateOrNull } from "@/lib/utils/date-display";
import type { CleaningFeedback } from "@/types/cleaning.types";

/** The upstream's limit on one message. */
export const FEEDBACK_MAX_LENGTH = 5000;

/** `read_at` is `null` until the manager has read it. */
export function isUnread(feedback: Pick<CleaningFeedback, "readAt">): boolean {
  return feedback.readAt == null;
}

/**
 * Is `feedback` something this viewer may "mark read"?
 *
 * Reading is the MANAGER's act: a message you wrote yourself is never waiting
 * for you, so it never offers the button to its own author (an auditor can
 * still see the list, and whether the manager has read what they sent).
 */
export function canMarkAsRead(
  feedback: Pick<CleaningFeedback, "readAt" | "createdBy">,
  viewerId: string | number | null | undefined
): boolean {
  if (!isUnread(feedback)) return false;
  return viewerId == null || String(feedback.createdBy) !== String(viewerId);
}

/** Up to two letters for an avatar: "Natalya Smith" → "NS", "Adler" → "A". */
export function authorInitials(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.slice(0, 2).map((word) => Array.from(word)[0] ?? "");
  return letters.join("").toLocaleUpperCase();
}

export type FeedbackDayKind = "today" | "yesterday" | "date" | "unknown";

export interface FeedbackDayGroup {
  /** Calendar day (`yyyy-MM-dd`, the VIEWER's local day), or `"unknown"`. */
  key: string;
  kind: FeedbackDayKind;
  /** The day itself, for the "date" label; `null` for `unknown`. */
  date: Date | null;
  items: CleaningFeedback[];
}

/**
 * Splits a list into the viewer's calendar days, in the order given — the
 * server sends newest first, so the groups come out "Today, Yesterday, …".
 * Only consecutive messages share a group, so an out-of-order list never
 * merges two distant days under one label. A timestamp that can't be read is
 * kept (never dropped) in an `unknown` group with no label.
 */
export function groupFeedbackByDay(
  items: readonly CleaningFeedback[],
  now: Date = new Date()
): FeedbackDayGroup[] {
  const groups: FeedbackDayGroup[] = [];
  for (const item of items) {
    const date = parseDateOrNull(item.createdAt);
    const key = date ? format(date, "yyyy-MM-dd") : "unknown";
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.items.push(item);
      continue;
    }
    let kind: FeedbackDayKind = "unknown";
    if (date) {
      const ago = differenceInCalendarDays(now, date);
      kind = ago === 0 ? "today" : ago === 1 ? "yesterday" : "date";
    }
    groups.push({ key, kind, date, items: [item] });
  }
  return groups;
}
