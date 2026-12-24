"use client";

import { useState } from "react";
import { perfectDayService } from "@/lib/api/services/perfect-day.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import { STORE_MANAGER_ROLE } from "@/lib/auth/roles";
import { addDaysIso } from "@/lib/perfect-day/dates";
import { debriefTemplate, wroteRecently } from "@/lib/perfect-day/debrief";

/** Logging out never waits longer than this for the check. */
const CHECK_TIMEOUT_MS = 6_000;

/**
 * The store NUMBERS this person manages themselves. Not asked: a super admin, someone being
 * impersonated, and the head (who holds the role for every store).
 */
function managedStores(): string[] {
  const { user, isImpersonating, isSuperAdmin } = useAuthStore.getState();
  if (!user || isImpersonating || isSuperAdmin() || user.globalRoles?.some((role) => role.name === STORE_MANAGER_ROLE)) return [];
  return user.stores.filter(({ store, directRoles }) => store.isActive !== false && directRoles.some((role) => role.name === STORE_MANAGER_ROLE)).map(({ store }) => store.id);
}

/** The stores to pick from when this person still has to write a debrief; [] = they may log out. */
async function storesOwed(signal: AbortSignal): Promise<string[]> {
  const stores = managedStores();
  if (stores.length === 0) return [];
  const userId = useAuthStore.getState().user?.id;
  const days = await Promise.all(stores.map((store) => perfectDayService.getTasks(store, undefined, { signal })));
  const wrote = (day: (typeof days)[number]) => wroteRecently(day.tasks, userId, Date.parse(day.now));
  if (days.some(wrote)) return [];
  const owed = stores.filter((_, i) => debriefTemplate(days[i].report_it ?? []));
  if (owed.length === 0) return [];
  // Just after midnight the one they wrote is on yesterday's list.
  const before = await Promise.all(stores.map((store, i) => perfectDayService.getTasks(store, addDaysIso(days[i].date, -1), { signal })));
  return before.some(wrote) ? [] : owed;
}

/** Checks for the person's own debrief before they log out. When the check cannot run, they are let out. */
export function useLogoutDebrief() {
  const [checking, setChecking] = useState(false);

  const check = async (): Promise<string[]> => {
    setChecking(true);
    try {
      return await storesOwed(AbortSignal.timeout(CHECK_TIMEOUT_MS));
    } catch {
      return [];
    } finally {
      setChecking(false);
    }
  };

  return { check, checking };
}
