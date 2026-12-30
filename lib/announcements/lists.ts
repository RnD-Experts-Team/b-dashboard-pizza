import type { Announcement } from "@/types/announcement.types";
import { questionNeedsAnswer } from "./question-form";

/**
 * Pure list rules behind the announcement store (no React, no requests), so they can be
 * tested from a plain node script.
 *
 * Two jobs: a post must never be listed twice, and a slow "unseen" answer must never put a
 * post back that the reader has just closed with "Got it".
 */

/** The same id twice keeps the FIRST row, in the list's own order. */
export function uniqueById<T extends { id: number }>(items: readonly T[]): T[] {
  const seen = new Set<number>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/** Oldest first; the id breaks a tie (a second's precision is all the server gives). */
export function byCreatedAtAsc(a: Announcement, b: Announcement): number {
  const ta = Date.parse(a.created_at);
  const tb = Date.parse(b.created_at);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
  return a.id - b.id;
}

/** What a list answer must know about the "Got it" presses of this page session. */
export interface AckContext {
  /** Posts whose mark-seen request is running right now. */
  inflight: ReadonlySet<number>;
  /** Post id → when the server CONFIRMED it as seen (ms since the epoch). */
  ackedAt: ReadonlyMap<number, number>;
  /** When the request being read was SENT (ms since the epoch). */
  startedAt: number;
  /**
   * The reader may write announcements (`WRITE_ANNOUNCEMENTS_ROUTE`): a required question
   * they have not answered does NOT bring a seen post back for them. Left out = false.
   */
  exempt?: boolean;
}

/**
 * Marked seen after this request left: the answer was worked out before the server knew,
 * so its "unseen" is out of date and must not be believed.
 */
function ackedAfterRequest(id: number, { ackedAt, startedAt }: AckContext): boolean {
  const at = ackedAt.get(id);
  return at !== undefined && at >= startedAt;
}

/**
 * The popup queue out of the server's unseen answer, oldest first, no post twice.
 *
 * A post is in it when it is unseen, or when its REQUIRED question is still unanswered (the
 * server brings a seen one back for that, but not for a reader who may write announcements:
 * `ctx.exempt`). Left out: one being marked seen right now, and an "unseen" post the reader
 * closed after this request was sent (a late answer, see above).
 */
export function unseenQueueOf(items: readonly Announcement[], ctx: AckContext): Announcement[] {
  return uniqueById(items)
    .filter((a) => {
      if (ctx.inflight.has(a.id)) return false;
      if (questionNeedsAnswer(a, { exempt: ctx.exempt })) return true;
      if (a.seen) return false;
      return !ackedAfterRequest(a.id, ctx);
    })
    .sort(byCreatedAtAsc);
}

/**
 * The feed out of the server's answer, no post twice, and a post the reader closed after
 * this request was sent keeps its "seen" (the late answer still says unseen).
 */
export function feedItemsOf(items: readonly Announcement[], ctx: Pick<AckContext, "ackedAt" | "startedAt">): Announcement[] {
  const context: AckContext = { inflight: new Set(), ...ctx };
  return uniqueById(items).map((a) =>
    a.seen === false && ackedAfterRequest(a.id, context) ? { ...a, seen: true } : a,
  );
}
