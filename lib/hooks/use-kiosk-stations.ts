"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { screenUsageService } from "@/lib/api/services/screen-usage.service";
import type { KioskStations } from "@/lib/screen-usage/types";

/**
 * The station kit of every station of the selected stores (HQ only, shared contract §4/§8).
 *
 * `access` says whether to show anything at all (same rule as useStationLinks):
 *   checking   the first answer has not arrived
 *   allowed    the person is HQ
 *   hidden     ScreensPizza answered 403 (not HQ) or 404 (a backend without station kits):
 *              the caller shows nothing, silently
 */
export type KioskStationsAccess = "checking" | "allowed" | "hidden";

const FORBIDDEN = 403;
const NOT_FOUND = 404;
const HIDDEN_STATUSES = [FORBIDDEN, NOT_FOUND];

interface Loaded {
  key: string;
  access: KioskStationsAccess;
  data: KioskStations | null;
  failed: boolean;
}

const NOTHING: Loaded = { key: "", access: "checking", data: null, failed: false };

/** @param stores store numbers; empty = nothing to load */
export function useKioskStations(stores: string[]) {
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>(NOTHING);
  const storesKey = stores.join(",");
  const key = storesKey ? `${storesKey}#${reload}` : "";

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const data = await screenUsageService.getKioskStations(storesKey.split(","), controller.signal);
        setLoaded({ key, access: "allowed", data, failed: false });
      } catch (err) {
        if (controller.signal.aborted) return;
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (status !== undefined && HIDDEN_STATUSES.includes(status)) {
          setLoaded({ key, access: "hidden", data: null, failed: false });
          return;
        }
        // A failed refresh keeps what is on screen.
        setLoaded((prev) => ({ key, access: prev.access, data: prev.data, failed: true }));
      }
    };
    void load();
    return () => controller.abort();
  }, [key, storesKey]);

  const refetch = useCallback(() => setReload((n) => n + 1), []);

  return {
    access: loaded.access,
    data: loaded.data,
    isLoading: key !== "" && loaded.key !== key,
    failed: loaded.key === key && loaded.failed,
    refetch,
  };
}
