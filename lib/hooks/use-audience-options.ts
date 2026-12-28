"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { announcementService } from "@/lib/api/services/announcement.service";
import { parseAnnouncementError, type AnnouncementError } from "@/lib/announcements/errors";
import type { AudienceRole, AudienceStore } from "@/types/announcement.types";

export type AudienceOptionsStatus = "idle" | "loading" | "ready" | "error";

/** How long the stores list waits for the ticking to settle before it asks. */
const STORES_DEBOUNCE_MS = 250;

export interface AudienceRolesLoad {
  status: AudienceOptionsStatus;
  /** A–Z with their counts. The previous answer stays while a refresh runs. */
  roles: AudienceRole[];
  error: AnnouncementError | null;
  retry: () => void;
}

/**
 * The roles an announcement can be aimed at ("By role" in the composer). Asked when
 * `enabled` turns on (the admin picked that audience, or is editing such a post), and
 * again each time it turns on: the counts are "people with the role right now".
 * Admin only: anyone else gets a 403 here, which the picker words on its own.
 */
export function useAudienceRoles(enabled: boolean, fallbackMessage: string): AudienceRolesLoad {
  const [state, setState] = useState<{
    status: AudienceOptionsStatus;
    roles: AudienceRole[];
    error: AnnouncementError | null;
  }>({ status: "idle", roles: [], error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setState((s) => ({ status: "loading", roles: s.roles, error: null }));
    announcementService
      .listAudienceRoles(controller.signal)
      .then((roles) => setState({ status: "ready", roles, error: null }))
      .catch((err: unknown) => {
        const error = parseAnnouncementError(err, fallbackMessage);
        if (error.kind === "cancelled") return;
        setState((s) => ({ status: "error", roles: s.roles, error }));
      });
    return () => controller.abort();
  }, [enabled, attempt, fallbackMessage]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}

export interface AudienceStoresLoad {
  status: AudienceOptionsStatus;
  /** The stores where the ticked roles are held. The previous answer stays while the next one loads. */
  stores: AudienceStore[];
  error: AnnouncementError | null;
  retry: () => void;
}

/**
 * The stores where people hold the ticked roles, reloaded when the ticked roles change
 * (a short wait first, so ticking three roles in a row asks once). With no role ticked
 * nothing is asked: the picker says to pick a role first.
 */
export function useAudienceStores(
  roles: readonly string[],
  enabled: boolean,
  fallbackMessage: string,
): AudienceStoresLoad {
  const [state, setState] = useState<{
    status: AudienceOptionsStatus;
    stores: AudienceStore[];
    error: AnnouncementError | null;
  }>({ status: "idle", stores: [], error: null });
  const [attempt, setAttempt] = useState(0);
  // A new array each render must not count as "the roles changed".
  const key = useMemo(() => JSON.stringify([...roles].sort()), [roles]);

  useEffect(() => {
    const picked: string[] = JSON.parse(key);
    if (!enabled || picked.length === 0) {
      setState((s) => (s.status === "idle" && s.stores.length === 0 ? s : { status: "idle", stores: [], error: null }));
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setState((s) => ({ status: "loading", stores: s.stores, error: null }));
      announcementService
        .listAudienceStores(picked, controller.signal)
        .then((stores) => setState({ status: "ready", stores, error: null }))
        .catch((err: unknown) => {
          const error = parseAnnouncementError(err, fallbackMessage);
          if (error.kind === "cancelled") return;
          setState((s) => ({ status: "error", stores: s.stores, error }));
        });
    }, STORES_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, enabled, attempt, fallbackMessage]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
