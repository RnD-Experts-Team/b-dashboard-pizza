"use client";

import { useCanAccessRoute } from "@/lib/auth/use-auth";
import { useApprovals } from "@/lib/hooks/use-approvals";
import { useStoreTasks } from "@/lib/hooks/use-store-tasks";
import { useSelectedStoreStore } from "@/lib/store";

const NO_STORES: readonly string[] = [];

/**
 * The selected store's tasks for the Screens view, or an idle result when the
 * user may not read them (the pizzasys rule `GET /engine/stores/{store}/tasks`),
 * and the reports at this store waiting on the viewer's OK (idle when the
 * pizzasys rule `GET /engine/approvals` does not let them in).
 * Chip, panel and alerts all call this: they share one list and one poll each.
 */
export function useScreenStoreTasks(storeNumber: string) {
  const selectedStore = useSelectedStoreStore((s) => s.selectedStore);
  const allowed = useCanAccessRoute({
    service: "Data",
    method: "GET",
    path: `/engine/stores/${storeNumber || "store"}/tasks`,
    storeId: selectedStore?.id,
  });
  const canApprove = useCanAccessRoute({
    service: "Data",
    method: "GET",
    path: "/engine/approvals",
    storeId: selectedStore?.id,
  });
  const tasks = useStoreTasks(allowed && storeNumber ? storeNumber : null);
  const approvals = useApprovals(canApprove && allowed && storeNumber ? [storeNumber] : NO_STORES);
  return { allowed, tasks, approvals };
}
