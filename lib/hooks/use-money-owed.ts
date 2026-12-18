"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { businessReportsService } from "@/lib/api/services/business-reports.service";
import { businessWeekEnd, businessWeekStart } from "@/lib/utils/business-week";
import type { MoneyOwedRow } from "@/types/business-reports.types";

const HTTP_FORBIDDEN = 403;

export interface UseMoneyOwedResult {
  /** The store's Money owed reports of the week, newest first; null until loaded (or when it failed). */
  data: MoneyOwedRow[] | null;
  isLoading: boolean;
  error: string | null;
  /** The caller may not read the report for this store (403). */
  forbidden: boolean;
  refetch: () => void;
}

/**
 * One store's Money owed reports (Perfect Day, through Data's Business Reports
 * `money-owed`) for the Tue–Mon business week holding `date`: what the V1 and
 * DSPR Money owed cards show. `store` is the store NUMBER ("03795-00001").
 */
export function useMoneyOwed(store: string | null, date: string | null): UseMoneyOwedResult {
  const [data, setData] = useState<MoneyOwedRow[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Which store the data on screen belongs to: a failed switch drops the previous store's rows.
  const loadedForRef = useRef<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!store || !date) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const response = await businessReportsService.getMoneyOwed(
        { startDate: businessWeekStart(date), endDate: businessWeekEnd(date), stores: [store], withStoreScore: false },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setData(response.stores.find((entry) => entry.store_number === store)?.money_owed ?? []);
      loadedForRef.current = store;
    } catch (err) {
      if (controller.signal.aborted) return;
      if (loadedForRef.current !== store) {
        setData(null);
        loadedForRef.current = null;
      }
      setForbidden(axios.isAxiosError(err) && err.response?.status === HTTP_FORBIDDEN);
      setError(err instanceof Error ? err.message : "Failed to load money owed.");
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, [store, date]);

  useEffect(() => {
    void fetchData();
    return () => abortRef.current?.abort();
  }, [fetchData]);

  return { data, isLoading, error, forbidden, refetch: () => void fetchData() };
}
