"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { courseDirectoryService } from "@/lib/api/services/course-directory.service";
import { normalizeUsers, type DirectoryPerson } from "@/lib/courses/directory";
import { parseCourseError, type CourseError } from "@/lib/courses/errors";
import { getToken } from "@/lib/courses/http";

/**
 * The people directory for the "Choose people" dialog. Loaded once the dialog is
 * first opened (`enabled`), kept for a few minutes, and shared: the cache belongs to
 * ONE sign-in (keyed by the token), a request already running is reused, and a
 * failed load is not kept. A `FORBIDDEN` answer is not an error to show: it means
 * "this account can't list people", so the dialog offers name search only.
 */

const TTL_MS = 5 * 60_000;

let cache: { at: number; token: string | null; people: DirectoryPerson[] } | null = null;
let inFlight: { token: string | null; promise: Promise<DirectoryPerson[]> } | null = null;

function fresh(): DirectoryPerson[] | null {
  return cache && cache.token === getToken() && Date.now() - cache.at < TTL_MS ? cache.people : null;
}

function load(force: boolean): Promise<DirectoryPerson[]> {
  if (!force) {
    const hit = fresh();
    if (hit) return Promise.resolve(hit);
  }
  const token = getToken();
  if (!inFlight || inFlight.token !== token || force) {
    const promise = courseDirectoryService
      .listAll()
      .then((raw) => {
        const people = normalizeUsers(raw);
        cache = { at: Date.now(), token, people };
        return people;
      })
      .finally(() => {
        if (inFlight?.promise === promise) inFlight = null;
      });
    inFlight = { token, promise };
  }
  return inFlight.promise;
}

export function useCourseDirectory(enabled: boolean) {
  const [people, setPeople] = useState<DirectoryPerson[] | null>(() => fresh());
  const [error, setError] = useState<CourseError | null>(null);
  const alive = useRef(true);

  const run = useCallback((force: boolean) => {
    setError(null);
    load(force)
      .then((result) => alive.current && setPeople(result))
      .catch((e) => alive.current && setError(parseCourseError(e)));
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (enabled && people === null && error === null) run(false);
  }, [enabled, people, error, run]);

  return {
    people,
    loading: enabled && people === null && error === null,
    /** The account can't list people: use name search instead. */
    forbidden: error?.code === "FORBIDDEN",
    /** A real failure (network, server): worth showing with a retry. */
    error: error && error.code !== "FORBIDDEN" ? error : null,
    reload: useCallback(() => run(true), [run]),
  };
}
