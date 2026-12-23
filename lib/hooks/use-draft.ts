"use client";

import { useCallback, useState } from "react";
import { editOf, sameMembers, withEdit, type ListEdit } from "@/lib/kpi/setup";

/**
 * Where unfinished edits wait while their tab is closed. A page keeps one and hands
 * it down, so opening another tab for a moment doesn't throw work away.
 */
export type DraftShelf = Map<string, unknown>;

/** State that is still there when its component comes back; `null` = nothing unfinished. */
function useKept<T>(shelf: DraftShelf, key: string) {
  const [kept, setKept] = useState<T | null>(() => (shelf.get(key) as T | undefined) ?? null);
  const keep = useCallback(
    (next: T | null) => {
      if (next === null) shelf.delete(key);
      else shelf.set(key, next);
      setKept(next);
    },
    [shelf, key],
  );
  return [kept, keep] as const;
}

/** An edit in progress on top of one saved value, which shows through until something is changed. */
export function useDraft<T extends string | number | null>(shelf: DraftShelf, key: string, saved: T) {
  const [draft, keep] = useKept<{ value: T }>(shelf, key);
  const value = draft ? draft.value : saved;
  return {
    value,
    dirty: draft !== null && draft.value !== saved,
    change: useCallback((next: T) => keep({ value: next }), [keep]),
    reset: useCallback(() => keep(null), [keep]),
  };
}

/** The same for a list. Kept as what was added and removed, so it still fits when the saved list changes under it. */
export function useListDraft<T extends string | number>(shelf: DraftShelf, key: string, saved: readonly T[]) {
  const [edit, keep] = useKept<ListEdit<T>>(shelf, key);
  const value = edit ? withEdit(saved, edit) : [...saved];
  return {
    value,
    edit: edit ?? { added: [], removed: [] },
    dirty: edit !== null && !sameMembers(value, saved),
    change: (next: readonly T[]) => keep(editOf(saved, next)),
    reset: useCallback(() => keep(null), [keep]),
  };
}
