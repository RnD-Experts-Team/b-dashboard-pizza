"use client";

import { Suspense } from "react";
import { PizzaLoader } from "@/components/shared/pizza-loader";
import { OfficeOnly } from "@/components/maintenance-tickets/office-only";
import { MyTrips } from "@/components/trip-portal";

/** The signed-in technician's trips (docs/MAINTENANCE-UI.md §4); one trip at `?trip=ID`. */
export default function MyTripsPage() {
  return (
    <Suspense fallback={<PizzaLoader fullScreen={false} />}>
      <OfficeOnly path="/my/trips">
        <MyTrips />
      </OfficeOnly>
    </Suspense>
  );
}
