import { create } from "zustand";
import { cleaningService } from "@/lib/api/services/cleaning.service";
import type { DueItem } from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The AuditApp cleaning tasks of one store + day, for the Perfect Day list. */
/*  Read through cleaningService.getDue (the Cleaning Chart's own route).     */
/*  Deliberately not useCleaningStore: its single `dueData` slot is written   */
/*  by the floating panel for whatever date it is on. The chip, the panel and */
/*  the page share one entry per store + day, like the Data list.             */
/* ────────────────────────────────────────────────────────────────────────── */

export interface CleaningEntryState {
  items: DueItem[];
  /** First load, nothing to show yet. */
  loading: boolean;
  /** Reloading over data already on screen. */
  refreshing: boolean;
  error: Error | null;
  updatedAt: number | null;
}

const EMPTY: CleaningEntryState = { items: [], loading: false, refreshing: false, error: null, updatedAt: null };

/** `storeId` is the numeric id the cleaning routes take. */
export const cleaningEntryKey = (storeId: number, date: string): string => `${storeId}|${date}`;

interface CleaningDayState {
  entries: Record<string, CleaningEntryState>;
  fetchDay: (storeId: number, date: string) => Promise<void>;
}

const inFlight = new Map<string, Promise<void>>();

export const usePerfectDayCleaningStore = create<CleaningDayState>()((set, get) => {
  const patch = (key: string, change: Partial<CleaningEntryState>) =>
    set((state) => ({ entries: { ...state.entries, [key]: { ...(state.entries[key] ?? EMPTY), ...change } } }));

  return {
    entries: {},

    fetchDay: (storeId, date) => {
      const key = cleaningEntryKey(storeId, date);
      const running = inFlight.get(key);
      if (running) return running;

      const hasData = get().entries[key]?.updatedAt != null;
      patch(key, hasData ? { refreshing: true } : { loading: true });

      const job = (async () => {
        try {
          const res = await cleaningService.getDue(storeId, date);
          patch(key, { items: res.items, loading: false, refreshing: false, error: null, updatedAt: Date.now() });
        } catch (err) {
          patch(key, { loading: false, refreshing: false, error: err instanceof Error ? err : new Error("Failed to load cleaning tasks.") });
        } finally {
          inFlight.delete(key);
        }
      })();
      inFlight.set(key, job);
      return job;
    },
  };
});

export const EMPTY_CLEANING_ENTRY = EMPTY;
