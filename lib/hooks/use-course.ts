"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { coursesService } from "@/lib/api/services/courses.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import type { CourseDetail, UpdateCoursePayload } from "@/types/courses.types";

/**
 * One course for the builder (`GET courses/{id}`), plus the one write every
 * Phase-1 control uses: `update()` (`POST courses/{id}`), which answers with the
 * whole course and replaces the copy on screen.
 *
 * The server is the referee: nothing here guesses what an update did. A failed
 * update leaves the copy untouched and throws a `CourseError` for the caller.
 * `refetch()` re-reads quietly (no skeleton), used after a refusal that means
 * "what you were looking at is out of date".
 */
export function useCourse(courseId: number | null) {
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(courseId !== null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<CourseError | null>(null);

  const requestId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const read = useCallback(
    async (mode: "load" | "refetch"): Promise<CourseError | null> => {
      if (courseId === null) return null;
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
        const result = await coursesService.get(courseId, controller.signal);
        if (id !== requestId.current) return null;
        setCourse(result);
        setError(null);
        return null;
      } catch (e) {
        if (id !== requestId.current) return null;
        const err = parseCourseError(e);
        if (err.code === "CANCELLED") return null;
        if (mode === "load") setError(err);
        return err;
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [courseId],
  );

  useEffect(() => {
    setCourse(null);
    void read("load");
    return () => abortRef.current?.abort();
  }, [read]);

  const update = useCallback(
    async (payload: UpdateCoursePayload): Promise<CourseDetail> => {
      if (courseId === null) {
        throw new CourseError({ code: "NOT_FOUND", message: "Course not found." });
      }
      // A write in flight makes any read still running stale.
      requestId.current++;
      abortRef.current?.abort();
      const result = await coursesService.update(courseId, payload);
      setCourse(result);
      setError(null);
      return result;
    },
    [courseId],
  );

  const reload = useCallback(() => read("load"), [read]);
  const refetch = useCallback(() => read("refetch"), [read]);

  return { course, loading, refreshing, error, reload, refetch, update };
}
