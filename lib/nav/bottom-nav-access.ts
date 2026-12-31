import type { CanAccessParams } from "@/lib/auth/can-access";
import { isFeatureEnabled } from "@/lib/config/features.store";
import { BOTTOM_NAV_ELIGIBLE_ITEMS, type BottomNavItem } from "./bottom-nav-items";

interface BottomNavAuth {
  hasPermission: (permission: string) => boolean;
  canAccessRoute: (params: CanAccessParams) => boolean;
}

export const MAX_BOTTOM_NAV_ITEMS = 4;

/**
 * Same 3-branch visibility check sidebar.tsx's isNavItemVisible uses.
 * Deliberately does NOT special-case super admins for `requiredPermission`
 * items — hasPermission() doesn't auto-bypass for them either in sidebar.tsx,
 * only canAccessRoute() does. Kept consistent rather than "fixed" here.
 */
export function isBottomNavItemEligible(
  item: BottomNavItem,
  auth: BottomNavAuth,
  storeId?: string
): boolean {
  if (item.feature && !isFeatureEnabled(item.feature)) return false;
  if (item.requiredPermission) {
    return auth.hasPermission(item.requiredPermission);
  }
  if (item.requirements) {
    return item.requirements(storeId).some((req) => auth.canAccessRoute(req));
  }
  return true;
}

export function getEligibleBottomNavItems(
  auth: BottomNavAuth,
  storeId?: string
): BottomNavItem[] {
  return BOTTOM_NAV_ELIGIBLE_ITEMS.filter((item) =>
    isBottomNavItemEligible(item, auth, storeId)
  );
}

export function getDefaultBottomNavItemIds(
  auth: BottomNavAuth,
  storeId?: string
): string[] {
  const items = getEligibleBottomNavItems(auth, storeId);
  // Our own technicians (trips of their own, no dashboards) work in Maintenance: its pages come first.
  const isTechnician = items.some((item) => item.id === "myTrips") && !items.some((item) => item.groupKey === "dashboards");
  const first = isTechnician ? items.filter((item) => item.groupKey === "maintenance") : [];
  return [...new Set([...first, ...items])]
    .slice(0, MAX_BOTTOM_NAV_ITEMS)
    .map((item) => item.id);
}
