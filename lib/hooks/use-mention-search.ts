"use client";

import { useEffect, useState } from "react";
import { announcementService } from "@/lib/api/services/announcement.service";
import { parseAnnouncementError, type AnnouncementError } from "@/lib/announcements/errors";
import type { AnnouncementMention } from "@/types/announcement.types";

export type MentionSearchStatus = "idle" | "loading" | "ready" | "error";

export interface MentionSearchState {
  status: MentionSearchStatus;
  results: AnnouncementMention[];
  error: AnnouncementError | null;
}

const DEBOUNCE_MS = 250;
const CACHE_MS = 60_000;
const CACHE_LIMIT = 50;
const cache = new Map<string, { at: number; results: AnnouncementMention[] }>();

function cached(query: string): AnnouncementMention[] | null {
  const hit = cache.get(query);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_MS) {
    cache.delete(query);
    return null;
  }
  return hit.results;
}

function remember(query: string, results: AnnouncementMention[]) {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(query, { at: Date.now(), results });
}

const IDLE: MentionSearchState = { status: "idle", results: [], error: null };

/**
 * The @ picker search: debounced (~250 ms), the previous request aborted when
 * the text changes, answers kept for a minute. `query` null = the picker is
 * closed; "" = just "@" typed (the server needs at least one letter).
 */
export function useMentionSearch(query: string | null): MentionSearchState {
  const [state, setState] = useState<MentionSearchState>(IDLE);

  useEffect(() => {
    const q = query?.trim() ?? "";
    if (query === null || q === "") {
      setState(IDLE);
      return;
    }
    const hit = cached(q.toLocaleLowerCase());
    if (hit) {
      setState({ status: "ready", results: hit, error: null });
      return;
    }

    setState((s) => ({ status: "loading", results: s.results, error: null }));
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      announcementService
        .searchMentionUsers(q, undefined, controller.signal)
        .then((results) => {
          remember(q.toLocaleLowerCase(), results);
          setState({ status: "ready", results, error: null });
        })
        .catch((err: unknown) => {
          const error = parseAnnouncementError(err);
          if (error.kind === "cancelled") return;
          setState({ status: "error", results: [], error });
        });
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return state;
}
