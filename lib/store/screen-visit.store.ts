import { create } from "zustand";
import { screenProjectService } from "@/lib/api/services/screen-project.service";
import type { ScreenVisitInfo } from "@/types/screen-project.types";

/**
 * The signed-in person's timed visit to a store's stations (holders of the drive-thru
 * permission, docs/SCREEN-PROJECT.md §18). Memory only: after a reload the page asks
 * ScreensPizza again, which hands back the visit still running with its own deadline.
 *
 * The deadline is kept in THIS browser's clock (`endsAt` = when the answer arrived +
 * `expires_in`), so a wrong system clock can't shorten or stretch it. At `endsAt`
 * `ScreenVisitWatcher` sets `expiredVisitId`; the Screens page and the mini-player
 * disconnect on it. ScreensPizza removes the visit from the rooms too, on its own.
 */
export interface ActiveScreenVisit {
  id: number;
  /** Store code (the one used in API paths). */
  storeId: string;
  /** Client epoch ms when the time is up. */
  endsAt: number;
  /** Extending is allowed from `endsAt - extendWindowMs`. */
  extendWindowMs: number;
  extendMinutes: number;
  extensions: number;
}

const MS_PER_SECOND = 1_000;

export type ExtendError = "too_early" | "ended" | "failed";

interface ScreenVisitState {
  visit: ActiveScreenVisit | null;
  /** The visit whose time ran out (cleared when a new one starts). */
  expiredVisitId: number | null;
  isExtending: boolean;
  extendError: ExtendError | null;

  setVisit: (storeId: string, info: ScreenVisitInfo) => void;
  extend: () => Promise<void>;
  markExpired: () => void;
  clear: () => void;
}

function toActive(storeId: string, info: ScreenVisitInfo): ActiveScreenVisit {
  return {
    id: info.id,
    storeId,
    endsAt: Date.now() + Math.max(0, info.expires_in) * MS_PER_SECOND,
    extendWindowMs: info.extend_window * MS_PER_SECOND,
    extendMinutes: info.extend_minutes,
    extensions: info.extensions,
  };
}

/** ScreensPizza's own error code from an axios error, if any. */
function errorCodeOf(err: unknown): string | undefined {
  return (err as { response?: { data?: { error?: unknown } } })?.response?.data?.error as string | undefined;
}

export const useScreenVisitStore = create<ScreenVisitState>()((set, get) => ({
  visit: null,
  expiredVisitId: null,
  isExtending: false,
  extendError: null,

  setVisit: (storeId, info) =>
    set((state) => ({
      visit: toActive(storeId, info),
      expiredVisitId: state.expiredVisitId === info.id ? state.expiredVisitId : null,
      extendError: null,
    })),

  extend: async () => {
    const { visit, isExtending } = get();
    if (!visit || isExtending) return;
    set({ isExtending: true, extendError: null });
    try {
      const info = await screenProjectService.extendVisit(visit.storeId, visit.id);
      // Still the same visit (not cleared or replaced while the request ran).
      if (get().visit?.id === visit.id) set({ visit: toActive(visit.storeId, info) });
      set({ isExtending: false });
    } catch (err) {
      const code = errorCodeOf(err);
      if (code === "ended") {
        set({ isExtending: false, extendError: "ended" });
        get().markExpired();
        return;
      }
      set({ isExtending: false, extendError: code === "too_early" ? "too_early" : "failed" });
    }
  },

  markExpired: () => {
    const { visit } = get();
    if (!visit) return;
    set({ visit: null, expiredVisitId: visit.id, isExtending: false });
  },

  clear: () => set({ visit: null, expiredVisitId: null, isExtending: false, extendError: null }),
}));
