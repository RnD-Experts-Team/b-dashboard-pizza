import { create } from "zustand";
import { PerfectDayError, perfectDayService } from "@/lib/api/services/perfect-day.service";
import { sortApprovals } from "@/lib/perfect-day/sort";
import type { ApprovalTask } from "@/types/perfect-day.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Pending approvals, one entry per set of stores. The Screens chip, the     */
/*  panels, the Perfect Day tab and the V1 card read the same entry, so a     */
/*  decision in one is seen in the others at once. Polling lives in           */
/*  lib/hooks/use-approvals.ts.                                               */
/* ────────────────────────────────────────────────────────────────────────── */

export interface ApprovalsEntry {
  items: ApprovalTask[];
  /** First load, nothing to show yet. */
  loading: boolean;
  /** Reloading over data already on screen. */
  refreshing: boolean;
  error: PerfectDayError | null;
  updatedAt: number | null;
}

const EMPTY: ApprovalsEntry = { items: [], loading: false, refreshing: false, error: null, updatedAt: null };

/** The entry of a set of store numbers: sorted, so the order they are asked in does not matter. */
export const approvalsKey = (stores: readonly string[]): string => [...new Set(stores)].sort().join("|");

interface ApprovalsState {
  entries: Record<string, ApprovalsEntry>;
  /** `key` is `approvalsKey(stores)`; an empty key does nothing. */
  fetchApprovals: (key: string) => Promise<void>;
  /** Takes a decided task out of every entry without waiting for the next poll. */
  removeTask: (store: string, id: number) => void;
}

const inFlight = new Map<string, Promise<void>>();

const toError = (err: unknown): PerfectDayError =>
  err instanceof PerfectDayError ? err : new PerfectDayError(err instanceof Error ? err.message : "Failed to load approvals.", "UNKNOWN");

export const usePerfectDayApprovalsStore = create<ApprovalsState>()((set, get) => {
  const patch = (key: string, change: Partial<ApprovalsEntry>) =>
    set((state) => ({ entries: { ...state.entries, [key]: { ...(state.entries[key] ?? EMPTY), ...change } } }));

  return {
    entries: {},

    fetchApprovals: (key) => {
      if (!key) return Promise.resolve();
      const running = inFlight.get(key);
      if (running) return running;

      const hasData = get().entries[key]?.updatedAt != null;
      patch(key, hasData ? { refreshing: true } : { loading: true });

      const load = async (): Promise<void> => {
        try {
          const items = await perfectDayService.getApprovals(key.split("|"));
          patch(key, { items: sortApprovals(items), loading: false, refreshing: false, error: null, updatedAt: Date.now() });
        } catch (err: unknown) {
          patch(key, { loading: false, refreshing: false, error: toError(err) });
        } finally {
          inFlight.delete(key);
        }
      };
      const job = load();
      inFlight.set(key, job);
      return job;
    },

    removeTask: (store, id) =>
      set((state) => ({
        entries: Object.fromEntries(
          Object.entries(state.entries).map(([key, entry]) => [
            key,
            { ...entry, items: entry.items.filter((task) => !(task.id === id && task.store_id === store)) },
          ]),
        ),
      })),
  };
});

export const EMPTY_APPROVALS_ENTRY = EMPTY;
