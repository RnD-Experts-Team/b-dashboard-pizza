"use client";

import { useCallback, useEffect, useMemo } from "react";
import { perfectDayService } from "@/lib/api/services/perfect-day.service";
import { startPolling } from "@/lib/perfect-day/polling";
import { EMPTY_APPROVALS_ENTRY, approvalsKey, usePerfectDayApprovalsStore } from "@/lib/store/perfect-day-approvals.store";
import type { ApprovalTask, ApprovalsApi, TaskInstance } from "@/types/perfect-day.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  useApprovals: the reports waiting for the caller's OK across stores.      */
/*                                                                            */
/*  Zustand only. Polls every POLL_MS while a consumer is mounted for the     */
/*  same set of stores (one shared timer, like useStoreTasks). A decision     */
/*  takes the task out of every list at once and refetches whatever the       */
/*  outcome, because a 409 means somebody else decided first.                 */
/* ────────────────────────────────────────────────────────────────────────── */

export type { ApprovalsApi };

const NONE: ApprovalTask[] = [];

/** @param stores store NUMBERS (03795-00012); an empty list stays idle. */
export function useApprovals(stores: readonly string[]): ApprovalsApi {
  const key = approvalsKey(stores);
  const entry = usePerfectDayApprovalsStore((s) => (key ? s.entries[key] : undefined)) ?? EMPTY_APPROVALS_ENTRY;
  const fetchApprovals = usePerfectDayApprovalsStore((s) => s.fetchApprovals);
  const removeTask = usePerfectDayApprovalsStore((s) => s.removeTask);

  const refetch = useCallback(() => fetchApprovals(key), [key, fetchApprovals]);

  useEffect(() => {
    if (!key) return undefined;
    void fetchApprovals(key);
    return startPolling(`approvals|${key}`, () => void fetchApprovals(key));
  }, [key, fetchApprovals]);

  const items = key ? entry.items : NONE;

  const byStore = useCallback((store: string): ApprovalTask[] => items.filter((task) => task.store_id === store), [items]);

  const decide = useCallback(
    async (task: TaskInstance, write: () => Promise<unknown>): Promise<void> => {
      try {
        await write();
        removeTask(task.store_id, task.id);
      } finally {
        await refetch();
      }
    },
    [refetch, removeTask],
  );

  const approve = useCallback(
    (task: TaskInstance) => decide(task, () => perfectDayService.approve(task.store_id, task.id)),
    [decide],
  );
  const reject = useCallback(
    (task: TaskInstance, reason: string) => decide(task, () => perfectDayService.reject(task.store_id, task.id, reason)),
    [decide],
  );

  return useMemo(
    () => ({ items, byStore, approve, reject, loading: entry.loading, error: entry.error, refetch }),
    [items, byStore, approve, reject, entry.loading, entry.error, refetch],
  );
}
