"use client";

import { useCallback, useEffect, useState } from "react";
import { paystubsService } from "@/lib/api/services/paystubs.service";
import type { StorePaystubs } from "@/types/paystubs.types";

/** One store's paystubs for a week (null = the newest week). */
export function usePaystubs(store: string, week: string | null) {
  const [data, setData] = useState<StorePaystubs | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    (async () => {
      setIsLoading(true);
      setFailed(false);
      try {
        const result = await paystubsService.list(store, week, controller.signal);
        if (!controller.signal.aborted) setData(result);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    })();

    return () => controller.abort();
  }, [store, week, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { data, isLoading, failed, retry };
}
