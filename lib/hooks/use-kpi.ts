"use client";

import { useMemo } from "react";
import { kpiService } from "@/lib/api/services/kpi.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import { periodKey, type PeriodRef } from "@/lib/kpi/periods";
import type {
  DisputePage,
  FlexSuggestion,
  KpiPayment,
  KpiPerson,
  PeriodKpiResponse,
  StoreKpiResponse,
} from "@/types/kpi.types";
import { useKpiResource, type KpiResource } from "./use-kpi-resource";

/* The reads of the two KPI pages: component → THESE → kpi.service → /api/data/**. */

/** One store's KPI for a period. */
export function useStoreKpi(store: string | null, ref: PeriodRef): KpiResource<StoreKpiResponse> {
  return useKpiResource(
    store ? `store:${store}:${periodKey(ref)}` : null,
    (signal) => kpiService.getStoreKpi(store as string, ref, signal),
    () => kpiService.peekStoreKpi(store as string, ref),
  );
}

/** Every store and manager of a period. Slow the first time. */
export function usePeriodKpi(ref: PeriodRef, enabled: boolean): KpiResource<PeriodKpiResponse> {
  return useKpiResource(
    enabled ? `period:${periodKey(ref)}` : null,
    (signal) => kpiService.getPeriod(ref, signal),
    () => kpiService.peekPeriod(ref),
  );
}

export const DISPUTES_PER_PAGE = 20;

export function useScoreDisputes(pending: boolean, page: number, enabled: boolean): KpiResource<DisputePage> {
  const query = { pending, page, perPage: DISPUTES_PER_PAGE };
  return useKpiResource(
    enabled ? `disputes:${pending ? "waiting" : "all"}:${page}` : null,
    (signal) => kpiService.getDisputes(query, signal),
    () => kpiService.peekDisputes(query),
  );
}

export function useFlexSuggestions(ref: PeriodRef, enabled: boolean): KpiResource<FlexSuggestion[]> {
  return useKpiResource(
    enabled ? `flex:${periodKey(ref)}` : null,
    (signal) => kpiService.getFlexSuggestions(ref, signal),
    () => kpiService.peekFlexSuggestions(ref),
  );
}

export function useKpiPayments(ref: PeriodRef, enabled: boolean): KpiResource<KpiPayment[]> {
  return useKpiResource(
    enabled ? `payments:${periodKey(ref)}` : null,
    (signal) => kpiService.getPayments(ref, signal),
    () => kpiService.peekPayments(ref),
  );
}

/** The full list of names, asked once and searched in the browser. */
export function useKpiPeople(enabled: boolean): KpiResource<KpiPerson[]> {
  return useKpiResource(
    enabled ? "people" : null,
    (signal) => kpiService.getPeople(signal),
    () => kpiService.peekPeople(),
  );
}

export interface KpiStoreOption {
  /** The store number, "03795-00001": what the KPI API takes. */
  number: string;
  /** The numeric id, which keys the permissions. */
  id: string;
  name: string;
}

/** The stores this person can see, by number, with their names. */
export function useKpiStores(): { stores: KpiStoreOption[]; nameOf: (number: string) => string } {
  const overviewStores = useAuthStore((s) => s.overviewStores);
  return useMemo(() => {
    const stores = (overviewStores ?? [])
      // Without a store number the KPI API can't be asked about it; its numeric id is not one.
      .flatMap((store) => (store.isActive !== false && store.storeId ? [{ number: store.storeId, id: store.id, name: store.name }] : []))
      .sort((a, b) => a.name.localeCompare(b.name));
    const names = new Map((overviewStores ?? []).flatMap((store) => (store.storeId ? [[store.storeId, store.name] as const] : [])));
    return { stores, nameOf: (number: string) => names.get(number) ?? number };
  }, [overviewStores]);
}
