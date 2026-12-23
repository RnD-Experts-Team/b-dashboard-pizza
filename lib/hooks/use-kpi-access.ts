"use client";

import { useMemo } from "react";
import { useAuthStore } from "@/lib/auth/auth.store";
import { STORE_MANAGER_ROLE } from "@/lib/auth/roles";
import { KPI_ROUTES, MANAGE_KPI_PERMISSION, type StoreRef } from "@/lib/kpi/access";

export interface KpiAccess {
  /** KPI management: `manage kpi`, held globally. */
  canManage: boolean;
  /** Dispute this store's score. */
  canDispute: (store: StoreRef) => boolean;
}

/**
 * What the signed-in user may do with the KPI, from the pizzasys auth rules.
 *
 * Disputing has one fallback: while NO rule exists for the dispute route, a Store
 * Manager of that store is offered the button and the server decides. As soon as
 * the rule exists, the rule alone decides.
 */
export function useKpiAccess(): KpiAccess {
  const canAccessRoute = useAuthStore((s) => s.canAccessRoute);
  const hasAuthRule = useAuthStore((s) => s.hasAuthRule);
  const getStoreRoles = useAuthStore((s) => s.getStoreRoles);
  const globalPermissions = useAuthStore((s) => s.globalPermissions);
  // The helpers read these through get(): subscribing recomputes the answer when they arrive.
  const authRules = useAuthStore((s) => s.authRules);
  const storePermissions = useAuthStore((s) => s.storePermissions);
  const user = useAuthStore((s) => s.user);

  return useMemo<KpiAccess>(
    () => ({
      canManage: globalPermissions.has(MANAGE_KPI_PERMISSION) || canAccessRoute(KPI_ROUTES.management()),
      canDispute: (store) => {
        const route = KPI_ROUTES.dispute(store);
        if (canAccessRoute(route)) return true;
        return !hasAuthRule(route) && getStoreRoles(store.storeId).includes(STORE_MANAGER_ROLE);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canAccessRoute, hasAuthRule, getStoreRoles, globalPermissions, authRules, storePermissions, user],
  );
}
