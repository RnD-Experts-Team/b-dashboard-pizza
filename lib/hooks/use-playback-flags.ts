"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { screenUsageService } from "@/lib/api/services/screen-usage.service";
import type { PlaybackFlags } from "@/lib/screen-usage/types";

/**
 * The suspected-playback flags of the selected stores and days (monitoring report).
 *
 * `access` says whether to show the section at all (same rule as useKioskStations):
 *   checking   the first answer has not arrived
 *   allowed    the flags were read
 *   hidden     ScreensPizza answered 403 (not allowed) or 404 (a backend without the flags):
 *              the caller shows nothing, silently
 */
export type PlaybackFlagsAccess = "checking" | "allowed" | "hidden";

const FORBIDDEN = 403;
const NOT_FOUND = 404;
const HIDDEN_STATUSES = [FORBIDDEN, NOT_FOUND];

export interface PlaybackFlagsParams {
  stores: string[];
  from: string;
  to: string;
  users?: number[];
}

interface Loaded {
  key: string;
  access: PlaybackFlagsAccess;
  data: PlaybackFlags | null;
  failed: boolean;
}

const NOTHING: Loaded = { key: "", access: "checking", data: null, failed: false };

/** @param params null = nothing to load */
export function usePlaybackFlags(params: PlaybackFlagsParams | null) {
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>(NOTHING);
  const query = params ? JSON.stringify(params) : "";
  const key = query ? `${query}#${reload}` : "";

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const data = await screenUsageService.getPlaybackFlags(JSON.parse(query) as PlaybackFlagsParams, controller.signal);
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
  }, [key, query]);

  const refetch = useCallback(() => setReload((n) => n + 1), []);

  return {
    access: loaded.access,
    data: loaded.data,
    isLoading: key !== "" && loaded.key !== key,
    failed: loaded.key === key && loaded.failed,
    refetch,
  };
}
