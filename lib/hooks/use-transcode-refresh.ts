"use client";

import { useEffect, useRef } from "react";
import { anyTranscoding } from "@/lib/courses/video-quality";
import type { CourseDetail } from "@/types/courses.types";

/** How often the builder re-reads a course whose videos are still being transcoded. */
export const TRANSCODE_REFRESH_MS = 20_000;

/**
 * While any video lesson of the open course is pending / processing / downloading, re-read the
 * course every 20 s so the transcode chip moves on its own. ONE interval: it stops when no lesson
 * is transcoding, while the tab is hidden (it re-reads once on return), and on unmount.
 */
export function useTranscodeRefresh(course: CourseDetail | null, refetch: () => Promise<unknown>): void {
  const active = anyTranscoding(course?.lessons);
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;

  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      stop();
      timer = setInterval(() => void refetchRef.current(), TRANSCODE_REFRESH_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        stop();
      } else {
        void refetchRef.current();
        start();
      }
    };
    if (document.visibilityState !== "hidden") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active]);
}
