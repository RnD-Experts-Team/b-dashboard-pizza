"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { coursesService } from "@/lib/api/services/courses.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import type { Course, CourseListQuery, Paginator } from "@/types/courses.types";

/**
 * One page of `GET courses`, re-asked whenever the query changes.
 *
 * - The previous page stays on screen while the next one loads (no flash of an
 *   empty table between filter changes); `loading` is only true with nothing to show.
 * - Answers to an older query are dropped (request counter + abort), so a slow
 *   reply can never overwrite a newer one.
 * - `refresh()` is the toolbar button: same query, rows stay visible, resolves to
 *   the error (or `null`) so the caller can toast it without replacing the table.
 */
export function useCoursesList(query: CourseListQuery) {
  const [page, setPage] = useState<Paginator<Course> | null>(null);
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
      const result = await coursesService.list(queryRef.current, controller.signal);
      if (id !== requestId.current) return null;
      setPage(result);
      setError(null);
      return null;
    } catch (e) {
      if (id !== requestId.current) return null;
      const err = parseCourseError(e);
      if (err.code === "CANCELLED") return null;
      // A failed refresh keeps the table; a failed load replaces it with the error.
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
