"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Remembered } from "@/lib/kpi/cache";
import { KpiError, toKpiError } from "@/lib/kpi/errors";

interface Slot<T> {
  key: string | null;
  data: T | null;
  error: KpiError | null;
}

/** How one question ended. `null` = a newer question or another key took its place. */
type Outcome<T> = { data: T } | { error: KpiError } | null;

export interface KpiResource<T> {
  data: T | null;
  /** Nothing to show yet. */
  loading: boolean;
  /** Asking again while the current numbers stay on screen. */
  refreshing: boolean;
  /** Only set when there is nothing to show instead of it. */
  error: KpiError | null;
  /** After a failure: ask again, back to the loading state. */
  retry: () => void;
  /** Ask again quietly. Resolves to the error, if any, so the caller can say so. */
  refresh: () => Promise<KpiError | null>;
  /** Ask again quietly, but only when what is shown is more than a minute old. */
  freshen: () => void;
  /** What is shown if it is no older than this, else a new answer. Throws when that fails. */
  latest: (maxAgeMs: number) => Promise<T>;
  /** What is shown may be out of date (a save that may have landed): `latest` asks again. */
  expire: () => void;
  /**
   * Show a change at once (a saved dispute). Say `refreshNext` when a `refresh` follows,
   * so that the numbers aren't asked for twice.
   */
  patch: (change: (current: T) => T, refreshNext?: boolean) => void;
}

/** Wait this long before asking when the key changes again and again (stepping through periods). */
const SETTLE_MS = 300;
const FRESH_MS = 60_000;

/**
 * One KPI read, asked again only when `key` changes or somebody asks for it: the
 * two KPI endpoints allow about 20 loads a minute, so there is no timer here, no
 * refresh on focus, and a remembered answer (`peek`) is used before asking.
 *
 * Numbers never outlive their key: another period's scores under a new heading
 * would be wrong, so a new key shows its cached copy (`peek`) or the loading state.
 */
export function useKpiResource<T>(
  key: string | null,
  read: (signal: AbortSignal) => Promise<T>,
  peek?: () => Remembered<T> | null,
): KpiResource<T> {
  const [slot, setSlot] = useState<Slot<T>>(() => ({ key, data: (key !== null && peek?.()?.value) || null, error: null }));
  const [refreshing, setRefreshing] = useState(false);
  const readRef = useRef(read);
  const peekRef = useRef(peek);
  const keyRef = useRef(key);
  const slotRef = useRef(slot);
  const abortRef = useRef<AbortController | null>(null);
  /** The question still on its way, if any. */
  const asking = useRef<{ quiet: boolean; answer: Promise<Outcome<T>> } | null>(null);
  /** When what is shown was loaded; `null` = nothing was yet. */
  const loadedAt = useRef<number | null>(null);
  const askedBefore = useRef(false);

  useEffect(() => {
    readRef.current = read;
    peekRef.current = peek;
    keyRef.current = key;
    slotRef.current = slot;
  });

  const run = useCallback((forKey: string, quiet: boolean): Promise<Outcome<T>> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRefreshing(quiet);
    if (!quiet) setSlot({ key: forKey, data: null, error: null });
    const replaced = () => controller.signal.aborted || keyRef.current !== forKey;
    const ask = async (): Promise<Outcome<T>> => {
      try {
        const data = await readRef.current(controller.signal);
        if (replaced()) return null;
        loadedAt.current = Date.now();
        setSlot({ key: forKey, data, error: null });
        return { data };
      } catch (err) {
        if (replaced()) return null;
        const error = toKpiError(err);
        // A failed quiet refresh keeps the numbers that are already on screen.
        setSlot((now) => (quiet && now.key === forKey && now.data !== null ? now : { key: forKey, data: null, error }));
        return { error };
      } finally {
        if (abortRef.current === controller) {
          asking.current = null;
          setRefreshing(false);
        }
      }
    };
    const answer = ask();
    asking.current = { quiet, answer };
    return answer;
  }, []);

  useEffect(() => {
    if (key === null) return;
    const ready = peekRef.current?.() ?? null;
    if (ready !== null) {
      askedBefore.current = true;
      loadedAt.current = ready.at;
      setSlot({ key, data: ready.value, error: null });
      return () => abortRef.current?.abort();
    }
    const timer = setTimeout(() => void run(key, false), askedBefore.current ? SETTLE_MS : 0);
    askedBefore.current = true;
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [key, run]);

  const retry = useCallback(() => {
    if (keyRef.current !== null) void run(keyRef.current, false);
  }, [run]);

  const refresh = useCallback(async () => {
    const outcome = keyRef.current === null ? null : await run(keyRef.current, true);
    return outcome && "error" in outcome ? outcome.error : null;
  }, [run]);

  const freshen = useCallback(() => {
    if (keyRef.current === null || asking.current || loadedAt.current === null) return;
    if (Date.now() - loadedAt.current > FRESH_MS) void run(keyRef.current, true);
  }, [run]);

  const latest = useCallback(
    async (maxAgeMs: number): Promise<T> => {
      const wanted = keyRef.current;
      const shown = slotRef.current;
      if (wanted === null) throw new KpiError("CANCELLED");
      const has = shown.key === wanted && shown.data !== null;
      if (has && loadedAt.current !== null && Date.now() - loadedAt.current <= maxAgeMs) return shown.data as T;
      let answer = run(wanted, has);
      let outcome = await answer;
      // Somebody asked again meanwhile: theirs is the newer answer.
      while (outcome === null && keyRef.current === wanted && asking.current && asking.current.answer !== answer) {
        answer = asking.current.answer;
        outcome = await answer;
      }
      if (outcome && "data" in outcome) return outcome.data;
      throw outcome?.error ?? new KpiError("CANCELLED");
    },
    [run],
  );

  const expire = useCallback(() => {
    if (loadedAt.current !== null) loadedAt.current = 0;
  }, []);

  const patch = useCallback(
    (change: (current: T) => T, refreshNext = false) => {
      setSlot((now) => (now.data === null ? now : { ...now, data: change(now.data) }));
      // An answer already on its way was asked before this change and would undo it.
      if (!refreshNext && asking.current && keyRef.current !== null) void run(keyRef.current, asking.current.quiet);
    },
    [run],
  );

  const current = slot.key === key ? slot : null;
  const data = current?.data ?? null;
  const error = current?.error ?? null;
  const loading = key !== null && data === null && error === null;
  return useMemo(
    () => ({ data, error, loading, refreshing, retry, refresh, freshen, latest, expire, patch }),
    [data, error, loading, refreshing, retry, refresh, freshen, latest, expire, patch],
  );
}
