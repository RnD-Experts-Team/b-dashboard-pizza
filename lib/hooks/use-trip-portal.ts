"use client";

/**
 * The technician's trip page: `/[locale]/trip/[token]` with no login, or one
 * of his own trips by id when he is signed in (`dashboard/my-trips`).
 *
 *   const portal = useTripPortal(token);
 *   portal.trip / portal.errorKind ("expired" → full-page message) / portal.buttons
 *   await portal.act((t) => tripPortalService.clockIn(t, { usingCar: true }));
 *
 * Every action returns the refreshed trip, which replaces the one shown.
 * A failed action keeps the trip on screen and reports `actionErrorKind`
 * ("network" → "No connection — Retry").
 */

import { useMemo } from "react";
import { portalErrorKind, tripPortalService, type TripRef } from "@/lib/api/services/trip-portal.service";
import { useMaintenanceMutation, useMaintenanceResource } from "@/lib/hooks/use-maintenance-resource";
import { buttonsForState } from "@/lib/maintenance-trips";
import type { PublicTrip } from "@/types/maintenance-system";

export { tripPortalService };
export type { TripRef };

export function useTripPortal(tripRef: TripRef) {
  const res = useMaintenanceResource(`trip-portal:${tripRef}`, (signal) => tripPortalService.getTrip(tripRef, signal));

  const mutation = useMaintenanceMutation(async (fn: (ref: TripRef) => Promise<PublicTrip>) => {
    const next = await fn(tripRef);
    res.setData(next);
    return next;
  });

  const trip = res.data;
  const buttons = useMemo(() => (trip ? buttonsForState(trip.state) : null), [trip]);

  return {
    ...res,
    trip,
    /** Why the page could not load (expired / not_found / network / …). */
    errorKind: res.error ? portalErrorKind(res.error) : null,
    buttons,
    act: mutation.run,
    pending: mutation.isPending,
    actionError: mutation.error,
    actionErrorKind: mutation.error ? portalErrorKind(mutation.error) : null,
    resetActionError: mutation.reset,
  };
}

/** The signed-in technician's trips, `perPage` of them ("Show more" asks for more). */
export function useMyTrips(status: "open" | "closed", perPage: number) {
  return useMaintenanceResource(`my-trips:${status}:${perPage}`, (signal) => tripPortalService.listMine(status, perPage, signal));
}
