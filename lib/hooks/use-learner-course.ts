"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import type { CourseProgressSummary, LearnerCourse } from "@/types/courses.types";

/**
 * One course as its learner sees it (`GET course-learning/{id}`): lessons with
 * their `state` (done / open / locked) and, for an open lesson, the signed video.
 *
 * A locked lesson carries no video and no questions, so the page must re-read
 * after a lesson completes to unlock the next one (`refetch`, quiet — the screen
 * keeps what it shows). `applySummary` lets a progress reply update the header's
 * numbers at once, before that re-read lands.
 *
 * A course that is not assigned, not published or unassigned answers 404; the
 * caller words it "This course is not available".
 */
export function useLearnerCourse(courseId: number | null) {
  const [course, setCourse] = useState<LearnerCourse | null>(null);
  const [loading, setLoading] = useState(courseId !== null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<CourseError | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const requestId = useRef(0);

  const read = useCallback(
    async (mode: "load" | "refetch"): Promise<LearnerCourse | null> => {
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
        const result = await courseLearningService.get(courseId, controller.signal);
        if (id !== requestId.current) return null;
        setCourse(result);
        setError(null);
        return result;
      } catch (e) {
        if (id !== requestId.current) return null;
        const err = parseCourseError(e);
        if (err.code === "CANCELLED") return null;
        // A failed quiet re-read keeps the course on screen; the next action will say why.
        if (mode === "load") setError(err);
        return null;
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

  /** Show the numbers a progress/quiz reply carried, without waiting for the re-read. */
  const applySummary = useCallback((summary: CourseProgressSummary) => {
    setCourse((prev) =>
      prev
        ? {
            ...prev,
            enrollment: {
              ...prev.enrollment,
              status: summary.status,
              progress_percent: summary.progress_percent,
              required_done: summary.required_done,
              required_total: summary.required_total,
            },
          }
        : prev,
    );
  }, []);

  return {
    course,
    loading,
    refreshing,
    error,
    reload: useCallback(() => read("load"), [read]),
    refetch: useCallback(() => read("refetch"), [read]),
    applySummary,
  };
}
