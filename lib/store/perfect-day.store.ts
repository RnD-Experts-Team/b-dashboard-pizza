import { create } from "zustand";
import { PerfectDayError, perfectDayService } from "@/lib/api/services/perfect-day.service";
import type { ReportItTemplate, TaskInstance, TasksResponse } from "@/types/perfect-day.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Perfect Day list store, one entry per store + day. The Screens bar chip,  */
/*  its panel and the Perfect Day page all read the same entry, so a save in  */
/*  one is seen in the others at once. Polling lives in                       */
/*  lib/hooks/use-store-tasks.ts.                                             */
/* ────────────────────────────────────────────────────────────────────────── */

export interface TasksEntry {
  tasks: TaskInstance[];
  reportIt: ReportItTemplate[];
  /** The business date the server answered for. */
  date: string | null;
  /** Server clock minus browser clock, ms, at the last answer. */
  offsetMs: number;
  /** First load, nothing to show yet. */
  loading: boolean;
  /** Reloading over data already on screen. */
  refreshing: boolean;
  error: PerfectDayError | null;
  updatedAt: number | null;
}

const EMPTY: TasksEntry = {
  tasks: [],
  reportIt: [],
  date: null,
  offsetMs: 0,
  loading: false,
  refreshing: false,
  error: null,
  updatedAt: null,
};

/** `date` undefined means "the store's today", which the server decides. */
export const entryKey = (store: string, date?: string | null): string => `${store}|${date ?? "today"}`;

interface PerfectDayState {
  entries: Record<string, TasksEntry>;
  fetchTasks: (store: string, date?: string | null) => Promise<void>;
  /** Puts a task the server just returned into the list without waiting for the next poll. */
  upsertTask: (store: string, date: string | null | undefined, task: TaskInstance) => void;
}

const inFlight = new Map<string, Promise<void>>();

const toError = (err: unknown): PerfectDayError =>
  err instanceof PerfectDayError ? err : new PerfectDayError(err instanceof Error ? err.message : "Failed to load tasks.", "UNKNOWN");

export const usePerfectDayStore = create<PerfectDayState>()((set, get) => {
  const patch = (key: string, change: Partial<TasksEntry>) =>
    set((state) => ({ entries: { ...state.entries, [key]: { ...(state.entries[key] ?? EMPTY), ...change } } }));

  return {
    entries: {},

    fetchTasks: (store, date) => {
      const key = entryKey(store, date);
      const running = inFlight.get(key);
      if (running) return running;

      const hasData = get().entries[key]?.updatedAt != null;
      patch(key, hasData ? { refreshing: true } : { loading: true });

      const load = async (): Promise<void> => {
        try {
          // Upcoming ones too: the day's total and the "Next" group need them.
          const res: TasksResponse = await perfectDayService.getTasks(store, date ?? undefined, { includeUpcoming: true });
          const serverNow = Date.parse(res.now);
          patch(key, {
            tasks: res.tasks,
            reportIt: res.report_it ?? [],
            date: res.date,
            offsetMs: Number.isFinite(serverNow) ? serverNow - Date.now() : 0,
            loading: false,
            refreshing: false,
            error: null,
            updatedAt: Date.now(),
          });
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

    upsertTask: (store, date, task) => {
      const key = entryKey(store, date);
      const entry = get().entries[key];
      if (!entry) return;
      const known = entry.tasks.some((t) => t.id === task.id);
      patch(key, { tasks: known ? entry.tasks.map((t) => (t.id === task.id ? task : t)) : [...entry.tasks, task] });
    },
  };
});

export const EMPTY_TASKS_ENTRY = EMPTY;
