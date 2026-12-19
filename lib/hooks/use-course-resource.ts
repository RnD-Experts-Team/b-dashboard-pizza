"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CourseError, parseCourseError } from "@/lib/courses/errors";

/**
 * One read-only resource (a report, a person, a history), asked again whenever
 * `key` changes. Same behaviour as the course list hook:
 *  - what is already on screen stays while the next answer loads (`loading` is
 *    only true with nothing to show);
 *  - an answer to an older key is dropped (counter + abort);
 *  - `refresh()` re-asks quietly and resolves to the error (or `null`) so the
 *    caller can toast it without replacing the screen.
 *
 * `fetcher` may change identity every render; only `key` decides when to re-ask.
 */
export function useCourseResource<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(key !== null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<CourseError | null>(null);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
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
      const result = await fetcherRef.current(controller.signal);
      if (id !== requestId.current) return null;
      setData(result);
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
  }, []);

  useEffect(() => {
    if (key === null) {
      setLoading(false);
      return;
    }
    void run("load");
    return () => abortRef.current?.abort();
  }, [key, run]);

  const reload = useCallback(() => run("load"), [run]);
  const refresh = useCallback(() => run("refresh"), [run]);

  return { data, loading, refreshing, error, reload, refresh };
}
