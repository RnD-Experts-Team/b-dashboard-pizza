import { create } from "zustand";
import { cleaningService, CleaningError } from "@/lib/api/services/cleaning.service";
import type {
  DueResponse,
  CleaningTask,
  EvaluationGrid,
  EvalRow,
  ItemValue,
  ChartVerdict,
  PeriodType,
  CompleteTaskPayload,
  DeclareNotDonePayload,
  CreateTaskPayload,
  UpdateTaskPayload,
  AllocationCopyRequest,
  AllocationCopyResponse,
  AllocationRemoveRequest,
  AllocationRemoveResponse,
  CleaningSettings,
} from "@/types/cleaning.types";

interface AllocationAmount {
  targetTaskId: number;
  amount: number;
}

function asError(err: unknown): CleaningError {
  return err instanceof CleaningError
    ? err
    : new CleaningError("Something went wrong.", "UNKNOWN");
}

interface CleaningState {
  /* ── Track 1: Due ── */
  dueData: DueResponse | null;
  dueLoading: boolean;
  dueError: CleaningError | null;
  fetchDue: (storeId: number, date: string) => Promise<void>;
  /** Silent re-fetch for background polling (proof media still compressing):
   *  never touches `dueLoading`/`dueError`, keeps what is on screen on failure,
   *  and drops the answer if the screen has moved to another store or date. */
  refreshDue: (storeId: number, date: string) => Promise<void>;
  completeTask: (
    storeId: number,
    taskId: number,
    payload: CompleteTaskPayload
  ) => Promise<void>;
  /** Can't Do — then the same guarded refresh as a completion. Undone with `uncompleteTask`. */
  declareNotDone: (
    storeId: number,
    taskId: number,
    payload: DeclareNotDonePayload
  ) => Promise<void>;
  uncompleteTask: (storeId: number, taskId: number, date: string) => Promise<void>;

  /* ── Track 1: Tasks ── */
  tasks: CleaningTask[];
  tasksLoading: boolean;
  tasksError: CleaningError | null;
  fetchTasks: () => Promise<void>;
  createTask: (payload: CreateTaskPayload) => Promise<CleaningTask>;
  updateTask: (taskId: number, payload: UpdateTaskPayload) => Promise<CleaningTask>;
  deleteTask: (taskId: number) => Promise<void>;

  /* ── Track 2: Evaluation grid ── */
  grid: EvaluationGrid | null;
  gridLoading: boolean;
  gridError: CleaningError | null;
  periodType: PeriodType;
  periodKey: string;
  setPeriod: (periodType: PeriodType, periodKey: string) => void;
  fetchGrid: (periodType: PeriodType, periodKey: string) => Promise<void>;
  /** Silent re-read of the grid on screen (used while proof is still being
   *  compressed): no loading flag, a failure is swallowed, and the answer is
   *  dropped if the period changed while it was in flight. */
  refreshGrid: (periodType: PeriodType, periodKey: string) => Promise<void>;
  setItemCell: (
    storeId: number,
    inspectionItemId: number,
    columnName: string,
    value: ItemValue,
    note?: string,
    images?: File[]
  ) => Promise<void>;
  /** `period` overrides the store's own selected period — the Due page grades
   *  into the week containing ITS selected date, which isn't necessarily the
   *  week the Evaluation tab is showing. Omit it to use the shared period. */
  setChartCell: (
    storeId: number,
    cleaningTaskId: number,
    verdict: ChartVerdict | "empty",
    period?: { periodType: PeriodType; periodKey: string }
  ) => Promise<void>;
  addInspectionItem: (name: string, weight?: number) => Promise<void>;
  removeInspectionItem: (id: number) => Promise<void>;
  /** PUT /inspection-items/{id} — weights are snapshotted per graded cell, so
   *  this never re-scores an evaluation that already went out. */
  updateInspectionItemWeight: (id: number, weight: number) => Promise<void>;
  /** Replaces the ENTIRE split for one source task in a single transaction
   *  (amounts must sum to the source task's weight exactly, server-enforced). */
  allocateWeight: (
    storeId: number,
    sourceTaskId: number,
    amounts: AllocationAmount[]
  ) => Promise<void>;
  deleteAllocation: (storeId: number, sourceTaskId: number) => Promise<void>;
  /** Copies the source store's whole saved split to other stores. A
   *  `dry_run` preview never touches grid state; a real run refetches so
   *  target stores' `allocations`/`absentTasks` reflect the copy. */
  copyAllocation: (payload: AllocationCopyRequest) => Promise<AllocationCopyResponse>;
  /** Clears saved splits from many stores in one call — the undo for
   *  `copyAllocation`. A `dry_run` preview never touches grid state; a real
   *  run refetches, since every affected store's chart score moves. */
  removeAllocations: (payload: AllocationRemoveRequest) => Promise<AllocationRemoveResponse>;
  /** Throws (does not swallow) a CONFLICT CleaningError with `.missing` set
   *  when the evaluation still has ungraded cells — the grid needs that to
   *  show which cells, not just "incomplete". */
  finalizeStore: (storeId: number) => Promise<void>;
  /** Gated by the "cleaning specialist" permission (not Super Admin only —
   *  confirmed against the live permission registry). Clears the lock and
   *  discards the frozen scores; the caller should refetch the grid after
   *  this resolves. */
  reopenStore: (storeId: number) => Promise<void>;

  /* ── Runtime settings (Dec 2026: deadline + media rules the UI reads) ── */
  settings: CleaningSettings | null;
  settingsLoading: boolean;
  /** True once a load has been attempted — a 403 (the caller may not read
   *  settings) must not be retried on every mount. */
  settingsTried: boolean;
  /** Never throws: the settings are an enhancement for the task form / picker
   *  hints, so a failure leaves `settings` null and the UI on safe defaults. */
  fetchSettings: () => Promise<CleaningSettings | null>;
  /** Called by the Settings dialog after a successful save, so the task form
   *  and upload picker see the new values without a refetch. */
  setSettings: (settings: CleaningSettings) => void;

  reset: () => void;
}

export const useCleaningStore = create<CleaningState>((set, get) => ({
  /* ── Due ── */
  dueData: null,
  dueLoading: false,
  dueError: null,

  fetchDue: async (storeId, date) => {
    set({ dueLoading: true, dueError: null });
    try {
      const dueData = await cleaningService.getDue(storeId, date);
      set({ dueData, dueLoading: false });
    } catch (err) {
      set({ dueError: asError(err), dueLoading: false });
    }
  },

  refreshDue: async (storeId, date) => {
    try {
      const dueData = await cleaningService.getDue(storeId, date);
      const shown = get().dueData;
      // Only apply it if the list on screen is still this store + day.
      if (shown && (shown.storeId !== storeId || shown.date !== date)) return;
      set({ dueData });
    } catch {
      /* a failed background poll must not replace good data with an error */
    }
  },

  completeTask: async (storeId, taskId, payload) => {
    await cleaningService.completeTask(storeId, taskId, payload);
    // Re-fetch the due list so computed statuses refresh. The guarded, silent
    // refresh: a video upload can take minutes, and if the person has moved to
    // another store or day meanwhile, the answer for THIS one must not replace
    // the list now on screen.
    await get().refreshDue(storeId, payload.date);
  },

  declareNotDone: async (storeId, taskId, payload) => {
    await cleaningService.declareNotDone(storeId, taskId, payload);
    await get().refreshDue(storeId, payload.date);
  },

  uncompleteTask: async (storeId, taskId, date) => {
    await cleaningService.uncompleteTask(storeId, taskId, date);
    await get().refreshDue(storeId, date);
  },

  /* ── Tasks ── */
  tasks: [],
  tasksLoading: false,
  tasksError: null,

  fetchTasks: async () => {
    set({ tasksLoading: true, tasksError: null });
    try {
      const tasks = await cleaningService.listTasks();
      set({ tasks, tasksLoading: false });
    } catch (err) {
      set({ tasksError: asError(err), tasksLoading: false });
    }
  },

  createTask: async (payload) => {
    const task = await cleaningService.createTask(payload);
    set((s) => ({ tasks: [task, ...s.tasks] }));
    return task;
  },

  updateTask: async (taskId, payload) => {
    const task = await cleaningService.updateTask(taskId, payload);
    set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? task : t)) }));
    return task;
  },

  deleteTask: async (taskId) => {
    await cleaningService.deleteTask(taskId);
    set((s) => ({ tasks: s.tasks.filter((t) => t.id !== taskId) }));
  },

  /* ── Evaluation grid ── */
  grid: null,
  gridLoading: false,
  gridError: null,
  periodType: "week",
  periodKey: "",

  setPeriod: (periodType, periodKey) => set({ periodType, periodKey }),

  fetchGrid: async (periodType, periodKey) => {
    set({ gridLoading: true, gridError: null, periodType, periodKey });
    try {
      const grid = await cleaningService.getEvaluations(periodType, periodKey);
      set({ grid, gridLoading: false });
    } catch (err) {
      set({ gridError: asError(err), gridLoading: false });
    }
  },

  refreshGrid: async (periodType, periodKey) => {
    try {
      const grid = await cleaningService.getEvaluations(periodType, periodKey);
      const shown = get();
      // Only apply it if the grid on screen is still this period.
      if (shown.periodType !== periodType || shown.periodKey !== periodKey) return;
      set({ grid });
    } catch {
      /* a failed background poll must not replace good data with an error */
    }
  },

  setItemCell: async (storeId, inspectionItemId, columnName, value, note, images) => {
    const { periodType, periodKey } = get();
    const row = await cleaningService.setCell({
      store_id: storeId,
      period_type: periodType,
      period_key: periodKey,
      kind: "item",
      inspection_item_id: inspectionItemId,
      value,
      note,
      images,
    });
    replaceRow(set, storeId, row);
  },

  setChartCell: async (storeId, cleaningTaskId, verdict, period) => {
    const state = get();
    const periodType = period?.periodType ?? state.periodType;
    const periodKey = period?.periodKey ?? state.periodKey;
    const row = await cleaningService.setCell({
      store_id: storeId,
      period_type: periodType,
      period_key: periodKey,
      kind: "chart",
      cleaning_task_id: cleaningTaskId,
      verdict,
    });
    // Only splice the recalculated row back in when this write targeted the
    // period the loaded grid is actually showing — an override writes to a
    // DIFFERENT period, and pasting its numbers into this grid would show
    // one week's scores under another week's heading.
    if (periodType === state.periodType && periodKey === state.periodKey) {
      replaceRow(set, storeId, row);
    }
  },

  addInspectionItem: async (name, weight) => {
    await cleaningService.addInspectionItem(name, weight);
    const { periodType, periodKey, fetchGrid } = get();
    await fetchGrid(periodType, periodKey);
  },

  removeInspectionItem: async (id) => {
    await cleaningService.deleteInspectionItem(id);
    const { periodType, periodKey, fetchGrid } = get();
    await fetchGrid(periodType, periodKey);
  },

  updateInspectionItemWeight: async (id, weight) => {
    await cleaningService.updateInspectionItem(id, { weight });
    const { periodType, periodKey, fetchGrid } = get();
    await fetchGrid(periodType, periodKey);
  },

  allocateWeight: async (storeId, sourceTaskId, amounts) => {
    const { periodType, periodKey, fetchGrid } = get();
    await cleaningService.setAllocation({
      store_id: storeId,
      period_type: periodType,
      period_key: periodKey,
      source_task_id: sourceTaskId,
      amounts: amounts.map((a) => ({ target_task_id: a.targetTaskId, amount: a.amount })),
    });
    await fetchGrid(periodType, periodKey);
  },

  deleteAllocation: async (storeId, sourceTaskId) => {
    const { periodType, periodKey, fetchGrid } = get();
    await cleaningService.deleteAllocation({
      store_id: storeId,
      period_type: periodType,
      period_key: periodKey,
      source_task_id: sourceTaskId,
    });
    await fetchGrid(periodType, periodKey);
  },

  copyAllocation: async (payload) => {
    const result = await cleaningService.copyAllocation(payload);
    if (!payload.dry_run) {
      const { periodType, periodKey, fetchGrid } = get();
      await fetchGrid(periodType, periodKey);
    }
    return result;
  },

  removeAllocations: async (payload) => {
    const result = await cleaningService.removeAllocations(payload);
    if (!payload.dry_run) {
      const { periodType, periodKey, fetchGrid } = get();
      await fetchGrid(periodType, periodKey);
    }
    return result;
  },

  finalizeStore: async (storeId) => {
    const { periodType, periodKey, fetchGrid } = get();
    await cleaningService.finalizeStore({
      store_id: storeId,
      period_type: periodType,
      period_key: periodKey,
    });
    // The response carries no row — refetch so `finalizedAt`/`scoreFrozen`
    // reflect the lock immediately instead of on the next unrelated fetch.
    await fetchGrid(periodType, periodKey);
  },

  reopenStore: async (storeId) => {
    const { periodType, periodKey, fetchGrid } = get();
    await cleaningService.reopenStore({
      store_id: storeId,
      period_type: periodType,
      period_key: periodKey,
    });
    await fetchGrid(periodType, periodKey);
  },

  /* ── Settings ── */
  settings: null,
  settingsLoading: false,
  settingsTried: false,

  fetchSettings: async () => {
    if (get().settingsLoading) return get().settings;
    set({ settingsLoading: true });
    try {
      const settings = await cleaningService.getSettings();
      set({ settings, settingsLoading: false, settingsTried: true });
      return settings;
    } catch {
      set({ settingsLoading: false, settingsTried: true });
      return null;
    }
  },

  setSettings: (settings) => set({ settings, settingsTried: true }),

  reset: () =>
    set({
      dueData: null,
      dueError: null,
      dueLoading: false,
      tasks: [],
      tasksError: null,
      grid: null,
      gridError: null,
      settings: null,
      settingsLoading: false,
      settingsTried: false,
    }),
}));

/** Swap a single recalculated row into the grid after an upsert. */
function replaceRow(
  set: (fn: (s: CleaningState) => Partial<CleaningState>) => void,
  storeId: number,
  row: EvalRow
) {
  set((s) => {
    if (!s.grid) return {};
    return {
      grid: {
        ...s.grid,
        rows: s.grid.rows.map((r) => (r.storeId === storeId ? row : r)),
      },
    };
  });
}
