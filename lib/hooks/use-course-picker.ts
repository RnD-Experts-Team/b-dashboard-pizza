"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import type { CourseLibraryItem } from "@/types/courses.types";

/** How many courses one request brings. */
export const COURSE_PICKER_PAGE_SIZE = 20;

/**
 * The public, published courses a person can pick from (`GET course-library`),
 * growing page by page ("Load more") and starting over whenever `search`
 * changes. Unlike `useCourseLibrary`, which swaps one page for the next, this
 * keeps what is already loaded. Nothing is asked while `enabled` is false.
 *
 * Late answers to an older search are dropped, and the rows are kept by course
 * id, so a course that shifts between pages is never listed twice.
 */
export function useCoursePicker(enabled: boolean, search: string) {
  const [items, setItems] = useState<CourseLibraryItem[]>([]);
  const [lastPage, setLastPage] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<CourseError | null>(null);
  const [moreError, setMoreError] = useState<CourseError | null>(null);
  const [attempt, setAttempt] = useState(0);

  const requestId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const query = search.trim();

  useEffect(() => {
    if (!enabled) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const id = ++requestId.current;

    setLoading(true);
    setError(null);
    setMoreError(null);
    setLoadingMore(false);

    courseLearningService
      .library({ ...(query ? { search: query } : {}), page: 1, per_page: COURSE_PICKER_PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (id !== requestId.current) return;
        setItems(result.data);
        setPage(result.current_page ?? 1);
        setLastPage(result.last_page ?? 1);
        setLoading(false);
      })
      .catch((e) => {
        if (id !== requestId.current) return;
        const err = parseCourseError(e);
        if (err.code === "CANCELLED") return;
        setItems([]);
        setPage(0);
        setLastPage(0);
        setError(err);
        setLoading(false);
      });

    return () => controller.abort();
  }, [enabled, query, attempt]);

  const loadMore = useCallback(() => {
    if (!enabled || loading || loadingMore || page === 0 || page >= lastPage) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const id = ++requestId.current;
    setLoadingMore(true);
    setMoreError(null);

    courseLearningService
      .library(
        { ...(query ? { search: query } : {}), page: page + 1, per_page: COURSE_PICKER_PAGE_SIZE },
        controller.signal,
      )
      .then((result) => {
        if (id !== requestId.current) return;
        setItems((current) => {
          const known = new Set(current.map((entry) => entry.course.id));
          return [...current, ...result.data.filter((entry) => !known.has(entry.course.id))];
        });
        setPage(result.current_page ?? page + 1);
        setLastPage(result.last_page ?? lastPage);
        setLoadingMore(false);
      })
      .catch((e) => {
        if (id !== requestId.current) return;
        const err = parseCourseError(e);
        if (err.code === "CANCELLED") return;
        setMoreError(err);
        setLoadingMore(false);
      });
  }, [enabled, loading, loadingMore, page, lastPage, query]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    items,
    loading,
    loadingMore,
    error,
    moreError,
    hasMore: page > 0 && page < lastPage,
    loadMore,
    retry,
  };
}
