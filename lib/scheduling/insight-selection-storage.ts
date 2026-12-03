import {
  DEFAULT_INSIGHT_SELECTION,
  isDefaultSelection,
  normalizeSelection,
  type InsightSelection,
} from "./insights";

/**
 * The weeks a manager chose to average over, remembered per store in this
 * browser. Storage can be missing, full or blocked, so every read and write is
 * guarded and a failure just means the default (the last four weeks).
 */

const key = (storeId: string) => `scheduling-insight-weeks:${storeId}`;

export function readInsightSelection(storeId: string): InsightSelection {
  try {
    const raw = window.localStorage.getItem(key(storeId));
    return raw ? normalizeSelection(JSON.parse(raw)) : DEFAULT_INSIGHT_SELECTION;
  } catch {
    return DEFAULT_INSIGHT_SELECTION;
  }
}

export function writeInsightSelection(storeId: string, selection: InsightSelection): void {
  try {
    if (isDefaultSelection(selection)) window.localStorage.removeItem(key(storeId));
    else window.localStorage.setItem(key(storeId), JSON.stringify(selection));
  } catch {
    // Not remembered; the choice still applies for this visit.
  }
}
