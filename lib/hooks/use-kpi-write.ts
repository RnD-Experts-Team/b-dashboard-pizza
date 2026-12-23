"use client";

import { useCallback, useRef, useState } from "react";
import { toKpiError, type KpiError } from "@/lib/kpi/errors";

/** One save at a time: its busy flag, and its failure kept to show beside the button. */
export function useKpiWrite() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<KpiError | null>(null);
  const running = useRef(false);

  /** Resolves to true when it was saved. A second call while one runs does nothing. */
  const run = useCallback(async (action: () => Promise<void>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setError(toKpiError(err));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);
  return { busy, error, run, clearError };
}
