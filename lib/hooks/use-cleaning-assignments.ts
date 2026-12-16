"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cleaningService, CleaningError } from "@/lib/api/services/cleaning.service";
import {
  buildDraft,
  buildSavePayload,
  canSave as canSaveDraft,
  clearTasks,
  hasUnsavedEdits,
  toggleEmployee,
  type AssignmentDraft,
} from "@/lib/cleaning/assignments";
import type { AssignmentGrid } from "@/types/cleaning.types";

/**
 * The Assign tab's data: one store + one day, an editable DRAFT laid over the
 * grid the server sent. Screen-local on purpose (no Zustand) — nothing else
 * reads it; the Due list re-reads `assigned_to` when its own tab opens.
 *
 * Only the newest request may write state: changing store/date (or refreshing)
 * while an older answer is still in flight must never paint the old day.
 */
export function useCleaningAssignments(storeId: number | null, date: string) {
  const [grid, setGrid] = useState<AssignmentGrid | null>(null);
  const [draft, setDraft] = useState<AssignmentDraft>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<CleaningError | null>(null);
  const [saving, setSaving] = useState(false);
  const token = useRef(0);

  const load = useCallback(async () => {
    const mine = ++token.current;
    if (storeId == null) {
      setGrid(null);
      setDraft({});
      setError(null);
      setLoading(false);
      return;
    }
    // Drop the previous day at once — a grid for another date under this date's
    // header would let someone save to the wrong day.
    setGrid(null);
    setDraft({});
    setError(null);
    setLoading(true);
    try {
      const res = await cleaningService.getAssignments(storeId, date);
      if (mine !== token.current) return;
      setGrid(res);
      setDraft(buildDraft(res));
    } catch (err) {
      if (mine !== token.current) return;
      if (err instanceof CleaningError && err.code === "CANCELLED") return;
      setError(err instanceof CleaningError ? err : new CleaningError(String(err), "UNKNOWN"));
    } finally {
      if (mine === token.current) setLoading(false);
    }
  }, [storeId, date]);

  useEffect(() => {
    void load();
    return () => {
      token.current++;
    };
  }, [load]);

  const toggle = useCallback((taskId: number, employeeId: number) => {
    setDraft((d) => toggleEmployee(d, taskId, employeeId));
  }, []);

  const clear = useCallback((taskIds: readonly number[]) => {
    setDraft((d) => clearTasks(d, taskIds));
  }, []);

  /** Throws a CleaningError on failure — the caller words the toast. */
  const save = useCallback(async () => {
    if (!grid || storeId == null) return;
    const mine = token.current;
    setSaving(true);
    try {
      const res = await cleaningService.saveAssignments(storeId, buildSavePayload(grid, draft));
      if (mine !== token.current) return;
      setGrid(res);
      setDraft(buildDraft(res));
    } finally {
      setSaving(false);
    }
  }, [grid, draft, storeId]);

  const dirty = useMemo(() => (grid ? hasUnsavedEdits(grid, draft) : false), [grid, draft]);
  const saveable = useMemo(() => (grid ? canSaveDraft(grid, draft) : false), [grid, draft]);

  return { grid, draft, loading, error, saving, dirty, saveable, toggle, clear, save, reload: load };
}
