"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useAnnouncementStore } from "@/lib/store/announcement.store";
import { useAnnouncementArrivalStore } from "@/lib/store/announcement-arrival.store";
import { AnnouncementArrivalNotice } from "./arrival/announcement-arrival-notice";

/**
 * The card (and everything it draws: the media, the body, the comment thread)
 * is a separate chunk, loaded only when there is something to show. Every
 * dashboard route mounts this shell, so it must stay tiny.
 */
const AnnouncementPopupCard = dynamic(
  () => import("./popup/announcement-popup-card").then((m) => m.AnnouncementPopupCard),
  { ssr: false },
);

/**
 * Whose first dashboard load in this page session has already shown the
 * unseen list. Module-wide on purpose: the dashboard layout (and this shell
 * with it) mounts again after a trip outside `/dashboard` or a language switch,
 * and that is not a page load.
 */
let loadedOnceFor: string | null = null;

/**
 * Mounted once in the dashboard layout. On the FIRST mount of a page session
 * (per signed-in user) it asks the store for the announcements this user has
 * not marked seen; when there are any, the forced popup card queues them all,
 * oldest first. On any later mount it never opens the popup directly: unseen
 * ones nobody was told about go through the arrival heads-up
 * (`lib/announcements/arrival.ts`). A failed fetch is silent: the popup never
 * gets in the way of the dashboard.
 *
 * The queue itself, "Got it" and the seen-state sync live in
 * `lib/store/announcement.store.ts`; the card is `popup/announcement-popup-card.tsx`.
 */
export function AnnouncementOnLoadPopup() {
  const loadUnseen = useAnnouncementStore((s) => s.loadUnseen);
  const catchUp = useAnnouncementArrivalStore((s) => s.catchUp);
  const userId = useAuthStore((s) => (s.user ? String(s.user.id) : null));
  const hasQueue = useAnnouncementStore((s) => s.unseen.queue.length > 0);

  // Once the card has been needed it stays mounted, so it can play its closing
  // animation after the last "Got it" empties the queue.
  const [needed, setNeeded] = useState(false);
  if (hasQueue && !needed) setNeeded(true);

  useEffect(() => {
    const controller = new AbortController();
    const loadFirst = async () => {
      await loadUnseen(controller.signal);
      if (useAnnouncementStore.getState().unseen.status === "success") loadedOnceFor = userId;
    };
    if (userId !== null && loadedOnceFor === userId) void catchUp(controller.signal);
    else void loadFirst();
    return () => controller.abort();
  }, [loadUnseen, catchUp, userId]);

  return (
    <>
      {/* For people already in the dashboard: a new one opens a few minutes after its notification. */}
      <AnnouncementArrivalNotice />
      {needed && <AnnouncementPopupCard mode="queue" />}
    </>
  );
}
