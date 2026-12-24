import { create } from "zustand";

/** Tabs of the floating Perfect Day panel. */
export type PerfectDayPanelTab = "tasks" | "debrief" | "notepad";

/** Where the panel should land: the store, a task of it, or the To approve group. */
export interface PerfectDayPanelTarget {
  /** Store NUMBER (03795-00012), the id the panel's store select uses. */
  storeId?: string;
  /** The task to open in the Tasks tab. */
  taskId?: number;
  /** `approve` scrolls the Tasks tab to its To approve group. */
  focus?: "approve";
}

interface PerfectDayPanelState {
  /** Set to request the floating panel open on a tab; the panel clears it once it has opened. */
  pendingTab: PerfectDayPanelTab | null;
  pendingTarget: PerfectDayPanelTarget | null;
  open: (tab: PerfectDayPanelTab, target?: PerfectDayPanelTarget) => void;
  clearPending: () => void;

  /**
   * Bumped after every successful write made from the panel or the Screens
   * list (a task, a cleaning complete or undo). Pages that show the same data
   * watch it and refetch quietly.
   */
  revision: number;
  bumpRevision: () => void;

  /**
   * The task open on the Perfect Day page's Tasks tab (null when none): the
   * dashboard-wide due alert stays quiet while the person is on a ringing one.
   */
  viewingTaskId: number | null;
  setViewingTaskId: (id: number | null) => void;
}

export const usePerfectDayPanelStore = create<PerfectDayPanelState>()((set) => ({
  pendingTab: null,
  pendingTarget: null,
  open: (tab, target) => set({ pendingTab: tab, pendingTarget: target ?? null }),
  clearPending: () => set({ pendingTab: null, pendingTarget: null }),

  revision: 0,
  bumpRevision: () => set((state) => ({ revision: state.revision + 1 })),

  viewingTaskId: null,
  setViewingTaskId: (id) => set({ viewingTaskId: id }),
}));
