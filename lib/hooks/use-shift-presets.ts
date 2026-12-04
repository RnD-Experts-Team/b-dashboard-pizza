"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import axios from "axios";
import {
  handleUnauthorized,
  schedulingService,
} from "@/lib/api/services/scheduling.service";
import { adaptShiftPreset } from "@/lib/scheduling/adapters";
import {
  parseSchedulingError,
  type SchedulingError,
} from "@/lib/scheduling/errors";
import type { ShiftPreset } from "@/types/scheduling.types";

/**
 * A store's own saved shift labels ("Morning 10:00–15:00").
 *
 * Both shift dialogs read this, and it changes only when a manager saves or
 * removes one here, so it is cached per store at module level: opening the add
 * dialog repeatedly, or mounting the second dialog, costs no request. A write
 * updates the cache and tells every mounted hook, so the two dialogs never
 * disagree.
 *
 * Saving is an upsert by label on the server — saving "Morning" again with new
 * times replaces the old one — and the cache mirrors that.
 */

const MINUTE_MS = 60_000;
const TTL_MINUTES = 5;
const TTL_MS = TTL_MINUTES * MINUTE_MS;

interface Entry {
  data: ShiftPreset[];
  fetchedAt: number;
}

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const NO_PRESETS: ShiftPreset[] = [];

function notify(): void {
  listeners.forEach((fn) => fn());
}

function writeCache(storeId: string, data: ShiftPreset[]): void {
  cache.set(storeId, {
    data: [...data].sort(
      (a, b) =>
        a.startTime.localeCompare(b.startTime) ||
        a.label.localeCompare(b.label),
    ),
    fetchedAt: Date.now(),
  });
  notify();
}

function isFresh(storeId: string): boolean {
  const hit = cache.get(storeId);
  return !!hit && Date.now() - hit.fetchedAt < TTL_MS;
}

async function fetchPresets(storeId: string): Promise<void> {
  try {
    const rows = await schedulingService.listShiftPresets(storeId);
    writeCache(storeId, (rows ?? []).map(adaptShiftPreset));
  } finally {
    inflight.delete(storeId);
  }
}

/**
 * One request per store at a time, however many hooks ask. It is not tied to
 * any one hook's abort signal: another hook may be waiting on the same request.
 */
function load(storeId: string): Promise<void> {
  const pending = inflight.get(storeId);
  if (pending) return pending;
  const request = fetchPresets(storeId);
  inflight.set(storeId, request);
  return request;
}

/** Outcome of a write, with the server's own wording on a refusal. */
export type PresetWriteResult = { ok: true } | { ok: false; message: string };

export interface UseShiftPresetsResult {
  presets: ShiftPreset[];
  isLoading: boolean;
  error: SchedulingError | null;
  /** Save (or replace, by label) a preset. */
  save: (input: {
    label: string;
    startTime: string;
    endTime: string;
  }) => Promise<PresetWriteResult>;
  remove: (presetId: string) => Promise<PresetWriteResult>;
}

export function useShiftPresets(storeId: string | null): UseShiftPresetsResult {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<SchedulingError | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    listeners.add(rerender);
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  useEffect(() => {
    if (!storeId || isFresh(storeId)) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const run = async () => {
      setIsLoading(true);
      try {
        await load(storeId);
      } catch (err) {
        if (controller.signal.aborted || axios.isCancel(err)) return;
        const parsed = parseSchedulingError(err, "Could not load shift presets.");
        if (handleUnauthorized(parsed.status)) return;
        setError(parsed);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };
    void run();
    return () => controller.abort();
  }, [storeId]);

  const save = useCallback<UseShiftPresetsResult["save"]>(
    async ({ label, startTime, endTime }) => {
      if (!storeId) return { ok: false, message: "No store is selected." };
      setError(null);
      try {
        const raw = await schedulingService.saveShiftPreset(storeId, {
          label,
          start_time: startTime,
          end_time: endTime,
        });
        const saved = adaptShiftPreset(raw);
        const rest = (cache.get(storeId)?.data ?? NO_PRESETS).filter(
          (p) => p.id !== saved.id && p.label !== saved.label,
        );
        writeCache(storeId, [...rest, saved]);
        return { ok: true };
      } catch (err) {
        const parsed = parseSchedulingError(err, "Could not save this preset.");
        if (handleUnauthorized(parsed.status)) return { ok: false, message: parsed.message };
        setError(parsed);
        return { ok: false, message: parsed.message };
      }
    },
    [storeId],
  );

  const remove = useCallback<UseShiftPresetsResult["remove"]>(
    async (presetId) => {
      if (!storeId) return { ok: false, message: "No store is selected." };
      setError(null);
      try {
        await schedulingService.deleteShiftPreset(storeId, presetId);
        writeCache(
          storeId,
          (cache.get(storeId)?.data ?? NO_PRESETS).filter((p) => p.id !== presetId),
        );
        return { ok: true };
      } catch (err) {
        const parsed = parseSchedulingError(err, "Could not remove this preset.");
        if (handleUnauthorized(parsed.status)) return { ok: false, message: parsed.message };
        setError(parsed);
        return { ok: false, message: parsed.message };
      }
    },
    [storeId],
  );

  return {
    presets: (storeId ? cache.get(storeId)?.data : undefined) ?? NO_PRESETS,
    isLoading,
    error,
    save,
    remove,
  };
}
