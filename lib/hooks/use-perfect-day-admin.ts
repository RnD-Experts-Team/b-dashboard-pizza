"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { perfectDayAdminService, PerfectDayError } from "@/lib/api/services/perfect-day-admin.service";
import { useRoles } from "@/lib/hooks/use-roles";
import type { BusyDay, StoreCashSettings, SupplierSchedule, TaskTemplate, TriggerMetric } from "@/types/perfect-day-admin.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Perfect Day setup hooks: each loads one thing, exposes `reload`, and      */
/*  keeps a failure as a PerfectDayError (the page words it).                 */
/* ────────────────────────────────────────────────────────────────────────── */

interface Loaded<T> {
  data: T;
  isLoading: boolean;
  error: PerfectDayError | null;
  reload: () => void;
  /** Replace the data in place (after a local edit the server already accepted). */
  setData: (next: T) => void;
}

function useLoaded<T>(initial: T, load: (() => Promise<T>) | null): Loaded<T> {
  const [data, setData] = useState<T>(initial);
  const [isLoading, setIsLoading] = useState(load !== null);
  const [error, setError] = useState<PerfectDayError | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!load) return;
    let cancelled = false;
    const run = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const next = await load();
        if (!cancelled) setData(next);
      } catch (err) {
        if (!cancelled) setError(err instanceof PerfectDayError ? err : new PerfectDayError(String(err), "UNKNOWN"));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [load, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, isLoading, error, reload, setData };
}

const EMPTY_TEMPLATES: TaskTemplate[] = [];
const EMPTY_BUSY: BusyDay[] = [];
const EMPTY_CASH: StoreCashSettings[] = [];
const EMPTY_SCHEDULES: SupplierSchedule[] = [];
const EMPTY_METRICS: TriggerMetric[] = [];

const loadTemplates = () => perfectDayAdminService.listTemplates(true);
const loadCash = () => perfectDayAdminService.listCashSettings();
const loadSchedules = () => perfectDayAdminService.listSupplierSchedules();
const loadMetrics = () => perfectDayAdminService.listTriggerMetrics();

/** Every template, soft-deleted ones included (`deleted_at` tells them apart). */
export function useTaskTemplates() {
  return useLoaded(EMPTY_TEMPLATES, loadTemplates);
}

/** One template by id; `null` id = a new, unsaved template (nothing to load). */
export function useTaskTemplate(id: number | null) {
  const load = useCallback(() => perfectDayAdminService.getTemplate(id as number), [id]);
  return useLoaded<TaskTemplate | null>(null, id === null ? null : load);
}

/** Busy days between two dates (inclusive), YYYY-MM-DD. */
export function useBusyDays(from: string, to: string) {
  const load = useCallback(() => perfectDayAdminService.listBusyDays(from, to), [from, to]);
  return useLoaded(EMPTY_BUSY, load);
}

/** Every store's cash settings. */
export function useCashSettings() {
  return useLoaded(EMPTY_CASH, loadCash);
}

/** Every store's supplier schedules (one row per store and supplier). */
export function useSupplierSchedules() {
  return useLoaded(EMPTY_SCHEDULES, loadSchedules);
}

/** Yesterday's numbers a "missed its limit" trigger can check. */
export function useTriggerMetrics() {
  return useLoaded(EMPTY_METRICS, loadMetrics);
}

/* ── Roles and what they may do (the setup warnings read them) ── */

// Defined outside the hook so the reference is stable (useRoles refetches when it changes).
const ROLES_PER_PAGE = 100;
const ROLES_FETCH_PARAMS = { perPage: ROLES_PER_PAGE };

export interface RoleCatalog {
  /** Every role name, sorted. */
  names: string[];
  isLoading: boolean;
  /** The role's permission names; null while unknown (not loaded, or the role came without permissions). */
  permissionsOf: (role: string) => ReadonlySet<string> | null;
}

/** The roles list with each role's permissions, loaded once for the whole template editor. */
export function useRoleCatalog(): RoleCatalog {
  const { roles, isLoading } = useRoles(ROLES_FETCH_PARAMS);

  return useMemo(() => {
    const permissions = new Map<string, ReadonlySet<string>>();
    roles.forEach((role) => {
      if (role.permissions) permissions.set(role.name, new Set(role.permissions.map((p) => p.name)));
    });
    return {
      names: roles.map((r) => r.name).sort((a, b) => a.localeCompare(b)),
      isLoading,
      permissionsOf: (role: string) => permissions.get(role) ?? null,
    };
  }, [roles, isLoading]);
}
