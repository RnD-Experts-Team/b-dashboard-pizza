"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { format, subDays } from "date-fns";
import { employeeRatingsService } from "@/lib/api/services/employee-ratings.service";
import { PerfectDayError } from "@/lib/api/services/perfect-day.service";
import type { EmployeeRatings } from "@/types/ratings.types";

/** How far back the employee page looks by default. */
export const RATINGS_RANGE_DAYS = 90;
const API_DAY = "yyyy-MM-dd";

export interface UseEmployeeRatingsResult {
  data: EmployeeRatings | null;
  isLoading: boolean;
  /** True once the server said 403: the section hides itself quietly. */
  forbidden: boolean;
  /** True when any other request failed. */
  failed: boolean;
  refetch: () => void;
}

/** One employee's shift ratings and notes for the last `days` days (90 by default). */
export function useEmployeeRatings(
  store: string | null,
  employeeId: number | null,
  days: number = RATINGS_RANGE_DAYS,
): UseEmployeeRatingsResult {
  const [data, setData] = useState<EmployeeRatings | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [failed, setFailed] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    if (!store || !employeeId) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setFailed(false);
    setForbidden(false);

    const today = new Date();
    const range = { from: format(subDays(today, days), API_DAY), to: format(today, API_DAY) };

    try {
      const response = await employeeRatingsService.getRatings(store, employeeId, range, controller.signal);
      if (!controller.signal.aborted) setData(response);
    } catch (err) {
      if (controller.signal.aborted || axios.isCancel(err)) return;
      setData(null);
      if (err instanceof PerfectDayError && err.code === "FORBIDDEN") setForbidden(true);
      else setFailed(true);
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, [store, employeeId, days]);

  useEffect(() => {
    void fetchData();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchData]);

  return { data, isLoading, forbidden, failed, refetch: fetchData };
}
