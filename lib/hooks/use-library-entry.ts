"use client";

import { useCallback, useEffect, useState } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import type { CourseLibraryItem } from "@/types/courses.types";

/** The most pages of 100 read while looking for one course. */
const MAX_PAGES = 5;

/**
 * Is this course in the library? Asked only by the course page when the caller
 * has no enrollment (`course-learning/{id}` answered 404): there is no
 * `GET course-library/{id}`, so the library is read page by page until the id
 * turns up. `item: null` once loaded = not public, not published, or not there.
 */
export function useLibraryEntry(courseId: number) {
  const [state, setState] = useState<{
    loading: boolean;
    item: CourseLibraryItem | null;
    error: CourseError | null;
  }>({ loading: true, item: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, item: null, error: null });
    (async () => {
      try {
        let item: CourseLibraryItem | null = null;
        for (let page = 1; page <= MAX_PAGES && !item; page++) {
          const result = await courseLearningService.library({ page, per_page: 100 }, controller.signal);
          item = result.data.find((entry) => entry.course.id === courseId) ?? null;
          if (page >= result.last_page) break;
        }
        if (!controller.signal.aborted) setState({ loading: false, item, error: null });
      } catch (e) {
        if (controller.signal.aborted) return;
        const error = parseCourseError(e);
        // A server without the library answers 404: the course is simply not available.
        setState({ loading: false, item: null, error: error.code === "NOT_FOUND" ? null : error });
      }
    })();
    return () => controller.abort();
  }, [courseId, attempt]);

  return { ...state, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}
