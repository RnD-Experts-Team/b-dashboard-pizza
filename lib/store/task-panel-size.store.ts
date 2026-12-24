import { create } from "zustand";
import { persist } from "zustand/middleware";

interface TaskPanelSizeState {
  /** The bigger view of the tasks panel, in Screens and on the floating button alike. Kept on this device. */
  big: boolean;
  toggleBig: () => void;
}

export const useTaskPanelSizeStore = create<TaskPanelSizeState>()(
  persist((set) => ({ big: false, toggleBig: () => set((s) => ({ big: !s.big })) }), { name: "perfect-day-panel-size" }),
);
