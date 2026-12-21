"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { perfectDayService, type PerfectDayError } from "@/lib/api/services/perfect-day.service";
import type { HandoversResponse } from "@/types/perfect-day.types";

/**
 * What "Leave a task" needs from the server: the tasks the caller left, the store's next times
 * and its managers. Loaded when the dialog or the view opens; `reload` runs after every write.
 */
export function useHandovers(store: string) {
  const [data, setData] = useState<HandoversResponse | null>(null);
  const [error, setError] = useState<PerfectDayError | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setData(await perfectDayService.listHandovers(store, signal));
        setError(null);
      } catch (err) {
        if (axios.isCancel(err)) return;
        setError(err as PerfectDayError);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [store],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  /** After a write: the list is refreshed quietly, the form stays as it is. */
  const reload = useCallback(() => load(), [load]);

  /** After a failed first load: back to the loading state. */
  const retry = useCallback(async () => {
    setLoading(true);
    await load();
  }, [load]);

  return { data, error, loading, reload, retry };
}
