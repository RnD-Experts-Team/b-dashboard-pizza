import { create } from "zustand";

/**
 * Names for breadcrumb crumbs that are really ids ("…/manage/1"). A page that
 * knows what the id stands for (a course title) registers it here against the
 * crumb's own href; `Breadcrumbs` shows it instead of the raw segment. Memory
 * only: the page re-registers on every visit, and a stale entry for another
 * href is never read.
 */
interface BreadcrumbLabelsState {
  labels: Record<string, string>;
  setLabel: (href: string, label: string) => void;
}

export const useBreadcrumbLabels = create<BreadcrumbLabelsState>((set) => ({
  labels: {},
  setLabel: (href, label) =>
    set((state) => (state.labels[href] === label ? state : { labels: { ...state.labels, [href]: label } })),
}));
