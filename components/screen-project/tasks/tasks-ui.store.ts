import { create } from "zustand";

/** The Screens view's task panel: open or closed, and which task is expanded. */
interface TasksUiState {
  panelOpen: boolean;
  selectedId: number | null;
  /** Opens the panel, on a task when given. */
  openPanel: (taskId?: number | null) => void;
  closePanel: () => void;
  togglePanel: () => void;
  select: (taskId: number | null) => void;
  /**
   * True while the Screens view's task layer is mounted: it owns the due alert
   * there, so the dashboard-wide alert stays quiet (never two toasts or beeps).
   */
  screensMounted: boolean;
  setScreensMounted: (mounted: boolean) => void;
}

export const useScreenTasksUiStore = create<TasksUiState>()((set) => ({
  panelOpen: false,
  selectedId: null,
  openPanel: (taskId = null) => set((s) => ({ panelOpen: true, selectedId: taskId ?? s.selectedId })),
  closePanel: () => set({ panelOpen: false }),
  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),
  select: (taskId) => set({ selectedId: taskId }),
  screensMounted: false,
  setScreensMounted: (mounted) => set({ screensMounted: mounted }),
}));
