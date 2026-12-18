"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PerfectDayError } from "@/lib/api/services/perfect-day.service";
import { perfectDayReviewService } from "@/lib/api/services/perfect-day-review.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import type { CanAccessParams } from "@/lib/auth/can-access";
import { isIsoDate } from "@/lib/perfect-day/dates";
import {
  baselineRange,
  matchPeriod,
  presetRange,
  REFRESH_MS,
  templatesOf,
  type DateRange,
  type TemplateChoice,
} from "@/lib/perfect-day/review";
import type {
  OversightCounts,
  OversightMeta,
  OversightQuery,
  OversightTask,
  OversightTasksQuery,
} from "@/types/perfect-day-review.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Task review hooks: who may open it, the filters in the URL, the counts    */
/*  (with the baseline for the deltas and the marks) and the paged task list. */
/* ────────────────────────────────────────────────────────────────────────── */

const isCanceled = (err: unknown): boolean => axios.isCancel(err) || (err instanceof Error && err.name === "CanceledError");

const toError = (err: unknown): PerfectDayError => (err instanceof PerfectDayError ? err : new PerfectDayError("Failed to load the review.", "UNKNOWN"));

/* ── Access ──────────────────────────────────────────────────────────────── */

/** "review all tasks": no store in the probe, the rule is for the head only. */
const ALL_RULE: CanAccessParams = { service: "Data", method: "GET", path: "/engine/oversight/all" };
/** "view perfect day oversight": probed once per store the user can see. */
const SCOPED_PATH = "/engine/oversight";
const STORE_SEPARATOR = "|";

export interface ReviewAccess {
  /** The unscoped rule passes: ask the `/all` twin. */
  all: boolean;
  /** Store NUMBERS whose scoped probe passes. */
  stores: string[];
  allowed: boolean;
}

export function useReviewAccess(): ReviewAccess {
  const all = useAuthStore((s) => s.canAccessRoute(ALL_RULE));
  // A string keeps the selector stable: the numeric ids only serve the probe, the answer is the store numbers.
  const key = useAuthStore((s) =>
    (s.overviewStores ?? [])
      .filter((store) => store.isActive !== false && s.canAccessRoute({ service: "Data", method: "GET", path: SCOPED_PATH, storeId: store.id }))
      .map((store) => store.storeId ?? store.id)
      .join(STORE_SEPARATOR),
  );
  const stores = useMemo(() => (key ? key.split(STORE_SEPARATOR) : []), [key]);
  return { all, stores, allowed: all || stores.length > 0 };
}

/* ── Filters in the URL ──────────────────────────────────────────────────── */

export const REVIEW_TABS = ["stores", "tasks", "people"] as const;
export type ReviewTab = (typeof REVIEW_TABS)[number];
const DEFAULT_TAB: ReviewTab = "stores";
const isTab = (value: string | null): value is ReviewTab => value !== null && (REVIEW_TABS as readonly string[]).includes(value);

const LIST_SEPARATOR = ",";
const listOf = (raw: string | null): string[] => (raw ? raw.split(LIST_SEPARATOR).filter(Boolean) : []);

export interface ReviewFilterPatch {
  range?: DateRange;
  /** Store numbers; empty = every store. */
  stores?: string[];
  /** Template ids; empty = every task. */
  templates?: number[];
  tab?: ReviewTab;
}

export interface ReviewFilters {
  range: DateRange;
  stores: string[];
  templates: number[];
  tab: ReviewTab;
  /** Anything but the default (this week, all stores, all tasks). */
  filtered: boolean;
  set: (patch: ReviewFilterPatch) => void;
  clear: () => void;
}

/** `from`, `to`, `stores`, `templates` and `tab` live in the URL; the default period is this week. */
export function useReviewFilters(): ReviewFilters {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const rawFrom = params.get("from");
  const rawTo = params.get("to");
  const rawStores = params.get("stores");
  const rawTemplates = params.get("templates");
  const rawTab = params.get("tab");

  const range = useMemo<DateRange>(() => {
    const valid = isIsoDate(rawFrom) && isIsoDate(rawTo) && rawFrom <= rawTo;
    return valid ? { from: rawFrom, to: rawTo } : presetRange("thisWeek");
  }, [rawFrom, rawTo]);
  const stores = useMemo(() => listOf(rawStores), [rawStores]);
  const templates = useMemo(
    () =>
      listOf(rawTemplates)
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0),
    [rawTemplates],
  );
  const tab: ReviewTab = isTab(rawTab) ? rawTab : DEFAULT_TAB;

  const replace = useCallback(
    (next: URLSearchParams) => {
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const set = useCallback(
    (patch: ReviewFilterPatch) => {
      const next = new URLSearchParams(params.toString());
      const write = (key: string, value: string | null) => (value ? next.set(key, value) : next.delete(key));
      if (patch.range) {
        const isDefault = matchPeriod(patch.range) === "thisWeek";
        write("from", isDefault ? null : patch.range.from);
        write("to", isDefault ? null : patch.range.to);
      }
      if (patch.stores) write("stores", patch.stores.join(LIST_SEPARATOR));
      if (patch.templates) write("templates", patch.templates.join(LIST_SEPARATOR));
      if (patch.tab) write("tab", patch.tab === DEFAULT_TAB ? null : patch.tab);
      replace(next);
    },
    [params, replace],
  );

  const clear = useCallback(() => {
    const next = new URLSearchParams();
    if (isTab(rawTab) && rawTab !== DEFAULT_TAB) next.set("tab", rawTab);
    replace(next);
  }, [rawTab, replace]);

  const filtered = Boolean(rawFrom || rawTo || stores.length || templates.length);
  return { range, stores, templates, tab, filtered, set, clear };
}

/* ── Counts ──────────────────────────────────────────────────────────────── */

interface CountsResult {
  query: OversightQuery;
  revision: number;
  current: OversightCounts | null;
  previous: OversightCounts | null;
  error: PerfectDayError | null;
  /** A background refresh failed: the answer on screen is the last good one. */
  refreshFailed: boolean;
}

/**
 * The baseline (the previous 7 days, or the previous period of a longer range) is for the deltas and for the
 * marks of the days before the range: when it fails the page still shows the current answer.
 */
async function loadPrevious(query: OversightQuery, signal: AbortSignal): Promise<OversightCounts | null> {
  try {
    return await perfectDayReviewService.getCounts({ ...query, ...baselineRange(query) }, signal);
  } catch (err: unknown) {
    if (signal.aborted || isCanceled(err)) throw err;
    return null;
  }
}

export interface TaskReview {
  current: OversightCounts | null;
  /** The baseline answer. It always spans at least 7 days ending the day before the range, so it also holds the days the marks need. */
  previous: OversightCounts | null;
  loading: boolean;
  error: PerfectDayError | null;
  /** The last background refresh failed; `current` is still the answer before it. */
  refreshFailed: boolean;
  /** Asks again, keeping the answer on screen until the new one arrives. */
  refresh: () => void;
  /** Asks again from scratch (the page shows its skeleton). */
  reload: () => void;
}

/**
 * @param query memoised by the caller: a new object means a new request.
 * @param live the range still runs today: ask again every minute, because overdue moves with the clock.
 */
export function useTaskReview(query: OversightQuery, live = false): TaskReview {
  const [result, setResult] = useState<CountsResult | null>(null);
  const [revision, setRevision] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!live) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setTick((n) => n + 1);
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [live]);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const [current, previous] = await Promise.all([
          perfectDayReviewService.getCounts(query, controller.signal),
          loadPrevious(query, controller.signal),
        ]);
        setResult({ query, revision, current, previous, error: null, refreshFailed: false });
      } catch (err: unknown) {
        if (controller.signal.aborted || isCanceled(err)) return;
        // After a first answer a failed refresh keeps it and says so; before one, it is an error.
        setResult((prev) =>
          prev && prev.query === query && prev.revision === revision && prev.current
            ? { ...prev, refreshFailed: true }
            : { query, revision, current: null, previous: null, error: toError(err), refreshFailed: false },
        );
      }
    };
    void load();
    return () => controller.abort();
  }, [query, revision, tick]);

  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const settled = result?.query === query && result.revision === revision;
  return {
    current: settled ? result.current : null,
    previous: settled ? result.previous : null,
    loading: !settled,
    error: settled ? result.error : null,
    refreshFailed: settled ? result.refreshFailed : false,
    refresh,
    reload,
  };
}

/* ── Template choices ────────────────────────────────────────────────────── */

const byName = (a: TemplateChoice, b: TemplateChoice): number => a.name.localeCompare(b.name);

/**
 * Every template seen in the answers so far, so the Tasks filter keeps offering
 * a template that the current filter has just hidden from the counts.
 */
export function useTemplateChoices(...sources: (OversightCounts | null)[]): TemplateChoice[] {
  const [known, setKnown] = useState<ReadonlyMap<number, string>>(new Map());
  const fresh = sources.flatMap((source) => (source ? templatesOf(source) : [])).filter((t) => known.get(t.id) !== t.name);
  if (fresh.length > 0) setKnown(new Map([...known, ...fresh.map((t): [number, string] => [t.id, t.name])]));
  return useMemo(() => [...known].map(([id, name]) => ({ id, name })).sort(byName), [known]);
}

/* ── Task list (the sheet) ───────────────────────────────────────────────── */

interface TasksState {
  query: OversightTasksQuery;
  revision: number;
  tasks: OversightTask[];
  meta: OversightMeta | null;
  error: PerfectDayError | null;
}

export interface OversightTasks {
  tasks: OversightTask[];
  /** All the tasks the filter matches, across pages. */
  total: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: PerfectDayError | null;
  loadMore: () => Promise<void>;
  reload: () => void;
}

const NONE: OversightTask[] = [];

/**
 * @param query memoised by the caller; its `page` is ignored (pages are appended by `loadMore`).
 * @param loadEverything keep asking for the next page until the filter's last one (the store view groups what it has).
 */
export function useOversightTasks(query: OversightTasksQuery, loadEverything = false): OversightTasks {
  const [state, setState] = useState<TasksState | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const page = await perfectDayReviewService.getTasks({ ...query, page: 1 }, controller.signal);
        setState({ query, revision, tasks: page.data, meta: page.meta, error: null });
      } catch (err: unknown) {
        if (controller.signal.aborted || isCanceled(err)) return;
        setState({ query, revision, tasks: [], meta: null, error: toError(err) });
      }
    };
    void load();
    return () => controller.abort();
  }, [query, revision]);

  const settled = state?.query === query && state.revision === revision ? state : null;
  const meta = settled?.meta ?? null;
  const hasMore = meta !== null && meta.current_page < meta.last_page;

  const loadMore = useCallback(async (): Promise<void> => {
    if (!settled || !meta || !hasMore) return;
    setLoadingMore(true);
    try {
      const page = await perfectDayReviewService.getTasks({ ...query, page: meta.current_page + 1 });
      setState((prev) => (prev && prev.query === query ? { ...prev, tasks: [...prev.tasks, ...page.data], meta: page.meta } : prev));
    } catch (err: unknown) {
      setState((prev) => (prev && prev.query === query ? { ...prev, error: toError(err) } : prev));
    } finally {
      setLoadingMore(false);
    }
  }, [settled, meta, hasMore, query]);

  useEffect(() => {
    if (loadEverything && hasMore && !loadingMore && !settled?.error) void loadMore();
  }, [loadEverything, hasMore, loadingMore, settled, loadMore]);

  const reload = useCallback(() => setRevision((n) => n + 1), []);
  return {
    tasks: settled?.tasks ?? NONE,
    total: meta?.total ?? 0,
    hasMore,
    loading: settled === null,
    loadingMore,
    error: settled?.error ?? null,
    loadMore,
    reload,
  };
}
