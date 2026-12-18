"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { cleaningService } from "@/lib/api/services/cleaning.service";
import { perfectDayService } from "@/lib/api/services/perfect-day.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import { canAccessCleaningTab } from "@/lib/auth/cleaning-access";
import { startPolling } from "@/lib/perfect-day/polling";
import { EMPTY_TASKS_ENTRY, entryKey, usePerfectDayStore } from "@/lib/store/perfect-day.store";
import { EMPTY_CLEANING_ENTRY, cleaningEntryKey, usePerfectDayCleaningStore } from "@/lib/store/perfect-day-cleaning.store";
import { usePerfectDayPanelStore } from "@/lib/store/perfect-day-panel.store";
import type { CompleteTaskPayload, DueItem } from "@/types/cleaning.types";
import type { ReportInput, StepSaveInput, StepSaveResponse, TaskInstance } from "@/types/perfect-day.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  useStoreTasks: the day's tasks for one store.                             */
/*                                                                            */
/*  Zustand only (no React Query). Polls every POLL_MS while at least one     */
/*  consumer is mounted for the same store + day (a shared timer, so the chip */
/*  and the panel do not poll twice) and refetches after every write.         */
/*  The store's AuditApp cleaning tasks ride along (see useStoreCleaning).    */
/* ────────────────────────────────────────────────────────────────────────── */

const CLOCK_TICK_MS = 5_000;

/** The server's clock (browser clock + offset), re-read every few seconds. */
export function useServerNow(offsetMs: number, tickMs: number = CLOCK_TICK_MS): number {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);
  return tick + offsetMs;
}

/**
 * The day's AuditApp cleaning tasks for the store with this NUMBER, through the
 * Cleaning Chart's own service. Idle (`allowed` false) unless the user may see
 * the Manager Hub's cleaning tab for that store, and until the day is known.
 */
function useStoreCleaning(store: string | null, date: string | null) {
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const canAccessRoute = useAuthStore((s) => s.canAccessRoute);
  const hasAnyRole = useAuthStore((s) => s.hasAnyRole);
  const match = useMemo(() => (store ? overviewStores?.find((o) => o.storeId === store) : undefined), [store, overviewStores]);
  // The cleaning routes take the numeric id of the store (as the floating panel and the Manager Hub send it).
  const numericId = match ? Number(match.id) : Number.NaN;
  const storeId = Number.isFinite(numericId) ? numericId : null;
  const allowed = match !== undefined && storeId !== null && canAccessCleaningTab("due", { canAccessRoute, hasAnyRole }, match.id);
  const ready = allowed && storeId !== null && date !== null;
  const key = ready ? cleaningEntryKey(storeId, date) : "";
  const entry = usePerfectDayCleaningStore((s) => (key ? s.entries[key] : undefined)) ?? EMPTY_CLEANING_ENTRY;
  const fetchDay = usePerfectDayCleaningStore((s) => s.fetchDay);

  const refetch = useCallback(async () => {
    if (allowed && storeId !== null && date !== null) await fetchDay(storeId, date);
  }, [allowed, storeId, date, fetchDay]);

  useEffect(() => {
    if (!allowed || storeId === null || date === null) return undefined;
    void fetchDay(storeId, date);
    return startPolling(`cleaning|${storeId}|${date}`, () => void fetchDay(storeId, date));
  }, [allowed, storeId, date, fetchDay]);

  return {
    allowed: ready,
    /** The numeric id the cleaning routes take, null when the store is not among the user's. */
    storeId,
    /** The store NUMBER, for the employee lookup of the completion form. */
    storeCode: store,
    /** YYYY-MM-DD the items are due on. */
    date,
    items: entry.items,
    loading: entry.loading,
    refreshing: entry.refreshing,
    /** A failed load: the Perfect Day list stays as it is. */
    error: entry.error,
    updatedAt: entry.updatedAt,
    refetch,
  };
}

/**
 * @param store store NUMBER (03795-00012), null to stay idle
 * @param date  YYYY-MM-DD, or undefined for the store's today
 */
export function useStoreTasks(store: string | null, date?: string) {
  const key = store ? entryKey(store, date) : "";
  const entry = usePerfectDayStore((s) => (key ? s.entries[key] : undefined)) ?? EMPTY_TASKS_ENTRY;
  const fetchTasks = usePerfectDayStore((s) => s.fetchTasks);
  const upsertTask = usePerfectDayStore((s) => s.upsertTask);

  const refetch = useCallback(async () => {
    if (store) await fetchTasks(store, date);
  }, [store, date, fetchTasks]);

  useEffect(() => {
    if (!store) return undefined;
    void fetchTasks(store, date);
    return startPolling(key, () => void fetchTasks(store, date));
  }, [store, date, key, fetchTasks]);

  const nowMs = useServerNow(entry.offsetMs);
  const cleaning = useStoreCleaning(store, date ?? entry.date);
  const refetchCleaning = cleaning.refetch;
  const cleaningStoreId = cleaning.storeId;
  const cleaningDate = cleaning.date;

  /** Both sources, after a cleaning write (pages that show the same data reload on the panel store's `revision`). */
  const refetchAll = useCallback(async () => {
    usePerfectDayPanelStore.getState().bumpRevision();
    await Promise.all([refetch(), refetchCleaning()]);
  }, [refetch, refetchCleaning]);

  /** Runs a write, then refetches whatever the outcome (a 409 means the list is stale). */
  const afterWrite = useCallback(
    async <T,>(write: () => Promise<T>): Promise<T> => {
      try {
        return await write();
      } finally {
        await refetch();
      }
    },
    [refetch],
  );

  const actions = useMemo(
    () => ({
      // Steps save as the manager works, so the answer (the whole task) goes into the list at once
      // and the refetch for the other views runs behind it instead of holding the next save back.
      saveStep: async (task: TaskInstance, stepId: number, input: StepSaveInput): Promise<StepSaveResponse> => {
        try {
          const res = await perfectDayService.saveStep(task.store_id, task.id, stepId, input);
          if (store) upsertTask(store, date, res.task);
          return res;
        } finally {
          void refetch();
        }
      },
      complete: (task: TaskInstance) => afterWrite(() => perfectDayService.complete(task.store_id, task.id)),
      skip: (task: TaskInstance, reason: string) => afterWrite(() => perfectDayService.skip(task.store_id, task.id, reason)),
      reopen: (task: TaskInstance) => afterWrite(() => perfectDayService.reopen(task.store_id, task.id)),
      /** Undo / "Cancel report" of a report filed by mistake. */
      cancel: (task: TaskInstance) => afterWrite(() => perfectDayService.cancel(task.store_id, task.id)),
      snooze: (task: TaskInstance, minutes: number) => afterWrite(() => perfectDayService.snooze(task.store_id, task.id, minutes)),
      /** Under a type when the template has them: `{ reportTypeId, note }`. */
      report: (templateId: number, input: ReportInput = {}) =>
        afterWrite(async () => {
          if (!store) throw new Error("No store selected.");
          return perfectDayService.report(store, templateId, input);
        }),
    }),
    [afterWrite, refetch, store, date, upsertTask],
  );

  const cleaningActions = useMemo(
    () => ({
      completeCleaning: async (item: DueItem, payload: CompleteTaskPayload): Promise<void> => {
        if (cleaningStoreId === null) throw new Error("No store selected.");
        try {
          await cleaningService.completeTask(cleaningStoreId, item.taskId, payload);
        } finally {
          await refetchAll();
        }
      },
      undoCleaning: async (item: DueItem): Promise<void> => {
        if (cleaningStoreId === null || cleaningDate === null) throw new Error("No store selected.");
        try {
          await cleaningService.uncompleteTask(cleaningStoreId, item.taskId, cleaningDate);
        } finally {
          await refetchAll();
        }
      },
    }),
    [cleaningStoreId, cleaningDate, refetchAll],
  );

  return {
    tasks: entry.tasks,
    reportIt: entry.reportIt,
    /** The business date the server answered for. */
    date: entry.date,
    nowMs,
    loading: entry.loading,
    refreshing: entry.refreshing,
    error: entry.error,
    updatedAt: entry.updatedAt,
    refetch,
    ...actions,
    /** The day's AuditApp cleaning tasks and their writes; `tasks` above stays the Data list only. */
    cleaning: { ...cleaning, ...cleaningActions, refetchAll },
  };
}

export type StoreTasks = ReturnType<typeof useStoreTasks>;
