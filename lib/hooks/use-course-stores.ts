"use client";

import { useEffect, useState } from "react";
import { coursesService } from "@/lib/api/services/courses.service";
import { parseCourseError, type CourseError } from "@/lib/courses/errors";
import { getToken } from "@/lib/courses/http";
import type { AudienceStore } from "@/types/courses.types";

/**
 * The stores HQ can name in Courses, from `GET course-audience` (the same list
 * the assign screen uses, with people counts). Not the signed-in user's own
 * stores: a Training Manager works across every store.
 *
 * Cached for a few minutes, and the in-flight request is shared, so the Manage
 * and Reports filters (and the assign screen later) cost ONE call. A failed load
 * is not kept, so the next mount tries again. The cache belongs to ONE sign-in:
 * it is keyed by the token, so signing in as someone else never shows them the
 * previous person's list.
 */

const TTL_MS = 5 * 60_000;

let cache: { at: number; token: string | null; stores: AudienceStore[] } | null = null;
let inFlight: { token: string | null; promise: Promise<AudienceStore[]> } | null = null;

function freshCache(): AudienceStore[] | null {
  return cache && cache.token === getToken() && Date.now() - cache.at < TTL_MS
    ? cache.stores
    : null;
}

function loadStores(): Promise<AudienceStore[]> {
  const cached = freshCache();
  if (cached) return Promise.resolve(cached);
  const token = getToken();
  if (!inFlight || inFlight.token !== token) {
    const promise = coursesService
      .audience()
      .then((audience) => {
        cache = { at: Date.now(), token, stores: audience.stores };
        return audience.stores;
      })
      .finally(() => {
        if (inFlight?.promise === promise) inFlight = null;
      });
    inFlight = { token, promise };
  }
  return inFlight.promise;
}

/** Forget the cache (after a sign-out, or a change to the store list). */
export function resetCourseStoresCache() {
  cache = null;
  inFlight = null;
}

export function useCourseStores(enabled = true) {
  const [stores, setStores] = useState<AudienceStore[] | null>(() =>
    enabled ? freshCache() : null,
  );
  const [error, setError] = useState<CourseError | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadStores()
      .then((result) => {
        if (alive) {
          setStores(result);
          setError(null);
        }
      })
      .catch((e) => {
        if (alive) setError(parseCourseError(e));
      });
    return () => {
      alive = false;
    };
  }, [enabled]);

  return { stores, loading: enabled && stores === null && error === null, error };
}
