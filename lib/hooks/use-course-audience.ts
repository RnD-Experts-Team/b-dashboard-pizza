"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { coursesService } from "@/lib/api/services/courses.service";
import { parseCourseError, type CourseError } from "@/lib/courses/errors";
import { getToken } from "@/lib/courses/http";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import type { AudiencePerson, AudienceRole, AudienceStore } from "@/types/courses.types";

/**
 * What the assign screen can pick from, via `GET course-audience`:
 *  - `useCourseAudience()`  the stores and roles (with people counts), loaded once
 *    and kept for a few minutes. The cache belongs to ONE sign-in (keyed by the
 *    token), the in-flight request is shared, and a failed load is not kept.
 *  - `useCoursePeopleSearch(query)`  people, only for 2+ characters, one request
 *    per pause in typing, the previous request cancelled by the next.
 */

const TTL_MS = 5 * 60_000;

interface Lists {
  stores: AudienceStore[];
  roles: AudienceRole[];
}

let cache: { at: number; token: string | null; lists: Lists } | null = null;
let inFlight: { token: string | null; promise: Promise<Lists> } | null = null;

function freshCache(): Lists | null {
  return cache && cache.token === getToken() && Date.now() - cache.at < TTL_MS ? cache.lists : null;
}

function loadLists(force: boolean): Promise<Lists> {
  if (!force) {
    const cached = freshCache();
    if (cached) return Promise.resolve(cached);
  }
  const token = getToken();
  if (!inFlight || inFlight.token !== token || force) {
    const promise = coursesService
      .audience()
      .then((audience) => {
        const lists = { stores: audience.stores, roles: audience.roles };
        cache = { at: Date.now(), token, lists };
        return lists;
      })
      .finally(() => {
        if (inFlight?.promise === promise) inFlight = null;
      });
    inFlight = { token, promise };
  }
  return inFlight.promise;
}

export function useCourseAudience() {
  const [lists, setLists] = useState<Lists | null>(() => freshCache());
  const [error, setError] = useState<CourseError | null>(null);
  const alive = useRef(true);

  const load = useCallback((force: boolean) => {
    setError(null);
    loadLists(force)
      .then((result) => alive.current && setLists(result))
      .catch((e) => alive.current && setError(parseCourseError(e)));
  }, []);

  useEffect(() => {
    alive.current = true;
    load(false);
    return () => {
      alive.current = false;
    };
  }, [load]);

  return {
    stores: lists?.stores ?? null,
    roles: lists?.roles ?? null,
    loading: lists === null && error === null,
    error,
    reload: useCallback(() => load(true), [load]),
  };
}

export const PEOPLE_MIN_CHARS = 2;

export function useCoursePeopleSearch(query: string) {
  const term = useDebouncedValue(query.trim(), 350);
  const active = term.length >= PEOPLE_MIN_CHARS;
  const [state, setState] = useState<{ term: string; people: AudiencePerson[] } | null>(null);
  const [error, setError] = useState<CourseError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) {
      setState(null);
      setError(null);
      return;
    }
    const controller = new AbortController();
    setError(null);
    coursesService
      .audience(term, controller.signal)
      .then((audience) => setState({ term, people: audience.people ?? [] }))
      .catch((e) => {
        const err = parseCourseError(e);
        if (err.code !== "CANCELLED") setError(err);
      });
    return () => controller.abort();
  }, [active, term, attempt]);

  const typing = query.trim().length >= PEOPLE_MIN_CHARS && query.trim() !== term;
  return {
    /** Fewer than the minimum characters: nothing is asked. */
    tooShort: !active && query.trim().length < PEOPLE_MIN_CHARS,
    people: active && state?.term === term ? state.people : null,
    loading: (active && state?.term !== term && error === null) || typing,
    error,
    retry: useCallback(() => setAttempt((n) => n + 1), []),
  };
}
