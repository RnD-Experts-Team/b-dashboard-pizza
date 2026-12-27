"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";

/**
 * Starts a public course (`POST course-library/{id}/start`). One at a time: a
 * second press while one is running does nothing. `start` resolves to `null` on
 * success (the button stays busy, the caller is about to leave or re-read), or to
 * the error. An answer that arrives after the screen is gone resolves to
 * `CANCELLED`, so nothing navigates or toasts for a page the person left.
 */
export function useStartCourse() {
  const [startingId, setStartingId] = useState<number | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const start = useCallback(async (courseId: number): Promise<CourseError | null> => {
    if (busy.current) return new CourseError({ code: "CANCELLED", message: "Already starting." });
    busy.current = true;
    setStartingId(courseId);
    try {
      await courseLearningService.start(courseId);
      if (!mounted.current) return new CourseError({ code: "CANCELLED", message: "The screen was closed." });
      return null;
    } catch (e) {
      busy.current = false;
      setStartingId(null);
      if (!mounted.current) return new CourseError({ code: "CANCELLED", message: "The screen was closed." });
      return parseCourseError(e);
    }
  }, []);

  return { startingId, start };
}
