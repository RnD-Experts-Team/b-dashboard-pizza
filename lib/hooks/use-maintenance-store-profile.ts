"use client";

/**
 * Store profile reads (MAINTENANCE §8). Writes go through
 * `useMaintenanceMutation(maintenanceStoreProfileService.x)`.
 */

import { useCallback, useState } from "react";
import { maintenanceStoreProfileService } from "@/lib/api/services/maintenance-store-profile.service";
import { useMaintenanceResource } from "@/lib/hooks/use-maintenance-resource";
import type { UnitIssue, Utility } from "@/types/maintenance-system";

export { maintenanceStoreProfileService };

const ISSUES_PER_PAGE = 10;

export function useStoreProfile(store: string | null) {
  const res = useMaintenanceResource(store ? `store-profile:${store}` : null, (signal) =>
    maintenanceStoreProfileService.getProfile(store as string, signal),
  );
  return { ...res, profile: res.data };
}

export function useEquipmentUnit(store: string | null, unitId: number | null) {
  const res = useMaintenanceResource(store && unitId ? `equipment-unit:${store}:${unitId}` : null, (signal) =>
    maintenanceStoreProfileService.getUnit(store as string, unitId as number, signal),
  );
  return { ...res, unit: res.data };
}

export function useUnitCosts(store: string, unitId: number, enabled: boolean) {
  const res = useMaintenanceResource(enabled ? `equipment-costs:${store}:${unitId}` : null, (signal) =>
    maintenanceStoreProfileService.getUnitCosts(store, unitId, signal),
  );
  return { ...res, costs: res.data };
}

export function useEquipmentTypes(enabled = true) {
  const res = useMaintenanceResource(enabled ? "equipment-types" : null, (signal) =>
    maintenanceStoreProfileService.listTypes(signal),
  );
  return { ...res, types: res.data?.data ?? [], groups: res.data?.groups ?? [] };
}

/** Every utility with its companies, for Manage. */
export function useUtilities() {
  const res = useMaintenanceResource("utilities", (signal) => maintenanceStoreProfileService.listUtilities(signal));
  return { ...res, utilities: res.data ?? [] };
}

export function useUtilityProviders(utility: Utility, enabled = true) {
  const res = useMaintenanceResource(enabled ? `utility-providers:${utility}` : null, (signal) =>
    maintenanceStoreProfileService.listProviders(utility, signal),
  );
  return { ...res, providers: res.data ?? [] };
}

/** A unit's issues, newest first, a page at a time ("Show more" appends). */
export function useUnitIssues(store: string, unitId: number, openOnly: boolean) {
  const listKey = `${store}:${unitId}:${openOnly}`;
  const [list, setList] = useState<{ key: string; page: number; rows: UnitIssue[] }>({ key: listKey, page: 1, rows: [] });
  // A different list starts again from its first page.
  if (list.key !== listKey) setList({ key: listKey, page: 1, rows: [] });
  const { page, rows } = list;

  const res = useMaintenanceResource(`equipment-issues:${listKey}:${page}`, async (signal) => {
    const next = await maintenanceStoreProfileService.listUnitIssues(
      store,
      unitId,
      { openOnly, page, perPage: ISSUES_PER_PAGE },
      signal,
    );
    if (!signal.aborted) {
      setList((prev) => ({ ...prev, rows: page === 1 ? next.data : [...prev.rows, ...next.data] }));
    }
    return next;
  });

  const meta = res.data?.meta ?? null;
  const showMore = useCallback(() => setList((prev) => ({ ...prev, page: prev.page + 1 })), []);
  return {
    rows,
    total: meta?.total ?? null,
    hasMore: meta ? meta.currentPage < meta.lastPage : false,
    showMore,
    isLoading: res.isLoading || res.isRefreshing,
    error: res.error,
    retry: res.refresh,
  };
}
