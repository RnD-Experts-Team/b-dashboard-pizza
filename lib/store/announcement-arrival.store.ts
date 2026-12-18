import { create } from "zustand";
import type { Notification } from "@/types/notification.types";
import {
  addArrival,
  arrivalFromNotification,
  dropArrivalIds,
  reconcileArrival,
  type ArrivalState,
} from "@/lib/announcements/arrival";
import { announcementService } from "@/lib/api/services/announcement.service";
import { useAnnouncementStore } from "@/lib/store/announcement.store";

/**
 * The wait between a new announcement and its popup, for people already in the
 * dashboard (rules in `lib/announcements/arrival.ts`). Memory only: a reload
 * opens the dashboard, and the on-load popup shows it anyway.
 */
interface ArrivalStore {
  arrival: ArrivalState | null;
  /** Called by the realtime hook for every notification; only announcement ones count. */
  noteNotification: (notification: Notification) => void;
  /**
   * Asks the server's unseen list and starts the heads-up for any unseen one
   * nobody was told about (a notification missed while the socket was down, or
   * one that came while the dashboard shell wasn't mounted). Never opens the
   * popup itself. A failed request changes nothing.
   */
  catchUp: (signal?: AbortSignal) => Promise<void>;
  setArrival: (arrival: ArrivalState | null) => void;
}

let catchUpInFlight: Promise<void> | null = null;

export const useAnnouncementArrivalStore = create<ArrivalStore>()((set, get) => {
  const runCatchUp = async (signal?: AbortSignal) => {
    try {
      const items = await announcementService.getUnseenAnnouncements(signal);
      // Already in the popup's queue: on screen (or about to be), nothing to warn about.
      const queued = new Set(useAnnouncementStore.getState().unseen.queue.map((a) => a.id));
      set({ arrival: reconcileArrival(get().arrival, items, queued, Date.now()) });
    } catch {
      // Silent: the next notification, reconnect or page load tries again.
    } finally {
      catchUpInFlight = null;
    }
  };

  return {
    arrival: null,
    noteNotification: (notification) => {
      const item = arrivalFromNotification(notification);
      if (!item) return;
      set((s) => ({ arrival: addArrival(s.arrival, item, Date.now()) }));
    },
    catchUp: (signal) => {
      catchUpInFlight ??= runCatchUp(signal);
      return catchUpInFlight;
    },
    setArrival: (arrival) => set({ arrival }),
  };
});

// Marked read in this tab (feed "Mark as read", the popup): no need to announce it any more.
useAnnouncementStore.subscribe((state) => {
  const { arrival } = useAnnouncementArrivalStore.getState();
  if (!arrival) return;
  const seen = state.feed.items.filter((a) => a.seen && arrival.ids.includes(a.id)).map((a) => a.id);
  if (seen.length === 0) return;
  useAnnouncementArrivalStore.setState({ arrival: dropArrivalIds(arrival, seen) });
});
