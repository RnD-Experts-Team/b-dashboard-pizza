"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { PerfectDayError, perfectDayService } from "@/lib/api/services/perfect-day.service";
import type { TaskInstance, TaskStatus } from "@/types/perfect-day.types";

const isCanceled = (err: unknown): boolean => axios.isCancel(err) || (err instanceof Error && err.name === "CanceledError");

interface HistoryResult {
  key: string;
  tasks: TaskInstance[];
  error: PerfectDayError | null;
}

/** History of a store between two days (the range endpoint: tasks without steps). */
export function useTaskHistory(store: string | null, from: string, to: string, status?: TaskStatus) {
  const [result, setResult] = useState<HistoryResult | null>(null);
  const [revision, setRevision] = useState(0);
  const key = `${store}|${from}|${to}|${status ?? ""}|${revision}`;

  useEffect(() => {
    if (!store) return undefined;
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await perfectDayService.getRange(store, { from, to, ...(status ? { status } : {}) }, controller.signal);
        setResult({ key, tasks: res.tasks, error: null });
      } catch (err: unknown) {
        if (isCanceled(err)) return;
        setResult({ key, tasks: [], error: err instanceof PerfectDayError ? err : new PerfectDayError("Failed to load history.", "UNKNOWN") });
      }
    };
    void load();
    return () => controller.abort();
  }, [store, from, to, status, key]);

  const reload = useCallback(() => setRevision((n) => n + 1), []);
  // Loading until the answer for the current key arrives; the previous list stays on screen meanwhile.
  const loading = !!store && result?.key !== key;
  return { tasks: result?.tasks ?? [], loading, error: result?.key === key ? result.error : null, reload };
}

/** One task with its steps and proofs, loaded when a history row opens. */
export function useTaskDetailLoad(store: string, id: number) {
  const [task, setTask] = useState<TaskInstance | null>(null);
  const [error, setError] = useState<PerfectDayError | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        setTask(await perfectDayService.getTask(store, id, controller.signal));
        setError(null);
      } catch (err: unknown) {
        if (isCanceled(err)) return;
        setError(err instanceof PerfectDayError ? err : new PerfectDayError("Failed to load the task.", "UNKNOWN"));
      }
    };
    void load();
    return () => controller.abort();
  }, [store, id]);

  return { task, error };
}
