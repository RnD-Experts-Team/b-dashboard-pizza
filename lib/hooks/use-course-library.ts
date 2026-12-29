"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import type { CourseLibraryItem, CourseLibraryQuery, Paginator } from "@/types/courses.types";

/**
 * One page of `GET course-library`, re-asked whenever the query changes. Same
 * rules as `useCoursesList`: the previous page stays while the next one loads,
 * late answers to an older query are dropped, and `refresh()` is quiet.
 */
export function useCourseLibrary(query: CourseLibraryQuery) {
  const [page, setPage] = useState<Paginator<CourseLibraryItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<CourseError | null>(null);

  const queryRef = useRef(query);
  queryRef.current = query;
  const requestId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (mode: "load" | "refresh"): Promise<CourseError | null> => {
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
      const result = await courseLearningService.library(queryRef.current, controller.signal);
      if (id !== requestId.current) return null;
      setPage(result);
      setError(null);
      return null;
    } catch (e) {
      if (id !== requestId.current) return null;
      const err = parseCourseError(e);
      if (err.code === "CANCELLED") return null;
      // A failed refresh keeps the list; a failed load replaces it with the error.
      if (mode === "load") setError(err);
      return err;
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const key = JSON.stringify(query);
  useEffect(() => {
    void run("load");
    return () => abortRef.current?.abort();
  }, [key, run]);

  const reload = useCallback(() => run("load"), [run]);
  const refresh = useCallback(() => run("refresh"), [run]);

  return { page, loading, refreshing, error, reload, refresh };
}
