"use client";

import { useEffect } from "react";
import { useCleaningFeedbackStore } from "@/lib/store/cleaning-feedback.store";

/** Don't re-ask more often than this when the tab is merely shown again. */
const REFOCUS_MIN_MS = 30_000;

/**
 * The unread-message count for the Feedback tab's badge.
 *
 * Asked once when the page opens (and when the store changes) and again when
 * the browser tab becomes visible after a while — there is no websocket, and a
 * manager's in-app notification is what says "something new arrived" in between.
 *
 * `enabled` must be false for anyone who can't read feedback, so nobody triggers
 * a 403 on every page open just to draw a badge.
 */
export function useFeedbackUnreadCount(storeId: number | null, enabled: boolean): number {
  const refreshUnread = useCleaningFeedbackStore((s) => s.refreshUnread);
  const count = useCleaningFeedbackStore((s) =>
    storeId != null ? (s.byStore[storeId]?.unreadCount ?? 0) : 0
  );

  useEffect(() => {
    if (!enabled || storeId == null) return;
    void refreshUnread(storeId);

    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last < REFOCUS_MIN_MS) return;
      last = Date.now();
      void refreshUnread(storeId);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled, storeId, refreshUnread]);

  return enabled ? count : 0;
}
