"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { screenProjectService, type StationLinkStatus } from "@/lib/api/services/screen-project.service";

/**
 * The station links of one store (HQ only, docs/SCREEN-PROJECT.md §17): each
 * station's link status, plus the two actions on it.
 *
 * `access` says whether to show anything at all:
 *   checking   the first answer has not arrived
 *   allowed    the person is HQ: `links` is the list
 *   hidden     ScreensPizza answered 403 (not HQ) or 404 (a backend without
 *              station links): the caller shows nothing, silently
 */
export type StationLinksAccess = "checking" | "allowed" | "hidden";

const FORBIDDEN = 403;
const NOT_FOUND = 404;
const HIDDEN_STATUSES = [FORBIDDEN, NOT_FOUND];

interface Loaded {
  /** The request this answer belongs to. */
  key: string;
  access: StationLinksAccess;
  links: StationLinkStatus[];
  /** The request failed (not a 403/404); `detail` is the server's own message when it sent one. */
  failed: boolean;
  detail: string;
}

const NOTHING: Loaded = { key: "", access: "checking", links: [], failed: false, detail: "" };

function messageOf(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const message: unknown = err.response?.data?.error?.message ?? err.response?.data?.message ?? err.message;
    return typeof message === "string" ? message : "";
  }
  return err instanceof Error ? err.message : "";
}

/**
 * @param storeNumber the store whose stations to list (null: nothing to load)
 * @param enabled     load only while the section is on screen (the dialog is open)
 */
export function useStationLinks(storeNumber: string | null, enabled: boolean) {
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>(NOTHING);
  const key = enabled && storeNumber ? `${storeNumber}#${reload}` : "";

  useEffect(() => {
    if (!key || !storeNumber) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const links = await screenProjectService.getStationLinks(storeNumber, controller.signal);
        setLoaded({ key, access: "allowed", links, failed: false, detail: "" });
      } catch (err) {
        if (controller.signal.aborted) return;
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (status !== undefined && HIDDEN_STATUSES.includes(status)) {
          setLoaded({ key, access: "hidden", links: [], failed: false, detail: "" });
          return;
        }
        // Keep this store's list on screen: a failed refresh must not blank what the person is working in.
        setLoaded((prev) => {
          const kept = prev.key.startsWith(`${storeNumber}#`) ? prev : NOTHING;
          return { key, access: kept.access, links: kept.links, failed: true, detail: messageOf(err) };
        });
      }
    };
    void load();
    return () => controller.abort();
  }, [key, storeNumber]);

  const refetch = useCallback(() => setReload((n) => n + 1), []);

  /** Creates or replaces the station's link and returns its secret key (shown once; never store it). */
  const createLink = useCallback(
    async (stationId: number): Promise<string> => {
      const secret = await screenProjectService.createStationLink(stationId);
      refetch();
      return secret;
    },
    [refetch],
  );

  /** Clears the device binding: the next device to open the link becomes the station. */
  const resetDevice = useCallback(
    async (stationId: number): Promise<void> => {
      await screenProjectService.resetStationDevice(stationId);
      refetch();
    },
    [refetch],
  );

  // An answer for another store never shows under this one.
  const sameStore = storeNumber !== null && loaded.key.startsWith(`${storeNumber}#`);
  const current = sameStore ? loaded : NOTHING;
  return {
    access: current.access,
    links: current.links,
    isLoading: key !== "" && loaded.key !== key,
    failed: loaded.key === key && loaded.failed,
    errorDetail: loaded.key === key ? loaded.detail : "",
    refetch,
    createLink,
    resetDevice,
  };
}
