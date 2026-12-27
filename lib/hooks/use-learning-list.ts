"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import type { LearningList } from "@/types/courses.types";

/**
 * "My courses" (`GET course-learning`): `to_do` (assigned) already sorted by the server
 * (overdue first, then the nearest due date), `self_started` and `completed`. Never re-sorted
 * here. `refresh()` re-reads quietly (no skeleton).
 */
export function useLearningList() {
  const [data, setData] = useState<LearningList | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<CourseError | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const requestId = useRef(0);

  const read = useCallback(async (mode: "load" | "refresh") => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const id = ++requestId.current;

    if (mode === "load") {
      setLoading(true);
      setError(null);
    } else {
      setRefreshing(true);
    }

    try {
      const result = await courseLearningService.list(controller.signal);
      if (id !== requestId.current) return;
      setData({
        to_do: result.to_do ?? [],
        self_started: result.self_started ?? [],
        completed: result.completed ?? [],
      });
      setError(null);
    } catch (e) {
      if (id !== requestId.current) return;
      const err = parseCourseError(e);
      if (err.code === "CANCELLED") return;
      // A failed quiet refresh keeps the list on screen.
      if (mode === "load" || !data) setError(err);
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
    // `data` only decides whether a failed refresh may replace the list with an error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void read("load");
    return () => abortRef.current?.abort();
  }, [read]);

  return {
    data,
    loading,
    refreshing,
    error,
    reload: useCallback(() => read("load"), [read]),
    refresh: useCallback(() => read("refresh"), [read]),
  };
}
