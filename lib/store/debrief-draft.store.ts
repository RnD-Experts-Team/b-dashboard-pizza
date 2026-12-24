import { create } from "zustand";

interface DebriefDraftState {
  /** Unsent debrief text by "user|store": closing the panel or the log-out dialog keeps it. Memory only. */
  drafts: Record<string, string>;
  setDraft: (key: string, text: string) => void;
  clearDraft: (key: string) => void;
}

export const useDebriefDraftStore = create<DebriefDraftState>()((set) => ({
  drafts: {},
  setDraft: (key, text) => set((state) => ({ drafts: { ...state.drafts, [key]: text } })),
  clearDraft: (key) =>
    set((state) => {
      const drafts = { ...state.drafts };
      delete drafts[key];
      return { drafts };
    }),
}));
