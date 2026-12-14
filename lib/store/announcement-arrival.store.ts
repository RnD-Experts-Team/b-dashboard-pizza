import { create } from "zustand";
import type { Notification } from "@/types/notification.types";
import { addArrival, isArrivalNotification, type ArrivalState } from "@/lib/announcements/arrival";

/**
 * The wait between a new announcement's notification and its popup, for people
 * already in the dashboard (rules in `lib/announcements/arrival.ts`). Memory
 * only: a reload opens the dashboard, and the on-load popup shows it anyway.
 */
interface ArrivalStore {
  arrival: ArrivalState | null;
  /** Called by the realtime hook for every notification; only announcement ones count. */
  noteNotification: (notification: Notification) => void;
  setArrival: (arrival: ArrivalState | null) => void;
}

function positiveId(value: unknown): number | null {
  const id = typeof value === "string" ? Number(value) : value;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

export const useAnnouncementArrivalStore = create<ArrivalStore>()((set) => ({
  arrival: null,
  noteNotification: (notification) => {
    if (!isArrivalNotification(notification.type)) return;
    const id = positiveId(notification.data?.announcement_id);
    if (id === null) return;
    set((s) => ({
      arrival: addArrival(
        s.arrival,
        {
          id,
          title: notification.title || notification.data?.title || "",
          colorStart: textOrNull(notification.data?.color_start),
          colorEnd: textOrNull(notification.data?.color_end),
        },
        Date.now(),
      ),
    }));
  },
  setArrival: (arrival) => set({ arrival }),
}));
