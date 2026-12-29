"use client";

import { useEffect, useState } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { parseCourseError } from "@/lib/courses/errors";

/** `unknown`: the server could not be asked. Nothing that saves may rely on it. */
export type PublicCoursesSupport = "checking" | "yes" | "no" | "unknown";

/** Only a "yes" is remembered: a "no" is asked again, so a deploy is picked up without a reload. */
let known = false;
let pending: Promise<PublicCoursesSupport> | null = null;

function probe(): Promise<PublicCoursesSupport> {
  pending ??= courseLearningService
    .library({ per_page: 1 })
    .then((): PublicCoursesSupport => {
      known = true;
      return "yes";
    })
    // 404 = the server has no course library. Anything else (offline, 5xx, 429)
    // says nothing about that, and is asked again on the next mount.
    .catch((e): PublicCoursesSupport => (parseCourseError(e).code === "NOT_FOUND" ? "no" : "unknown"))
    .then((result) => {
      pending = null;
      return result;
    });
  return pending;
}

/**
 * Does the server have public courses? Everything about them (the library tab,
 * the switches, the filter) hangs on this, so a backend release turns them on
 * with no frontend change.
 */
export function usePublicCourses(): PublicCoursesSupport {
  const [support, setSupport] = useState<PublicCoursesSupport>(known ? "yes" : "checking");

  useEffect(() => {
    if (known) return;
    let alive = true;
    void probe().then((result) => {
      if (alive) setSupport(result);
    });
    return () => {
      alive = false;
    };
  }, []);

  return support;
}
