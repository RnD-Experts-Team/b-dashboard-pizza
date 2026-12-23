"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { currentPeriod, parsePeriod, periodBounds, samePeriod, type PeriodBounds, type PeriodRef } from "@/lib/kpi/periods";

/**
 * What the page shows lives in the URL, so a refresh, the back button and a link
 * sent to somebody all open the same thing. The address is replaced in place
 * (Next keeps `useSearchParams` in step with it): no page load, no scroll jump.
 */
export function useKpiUrl() {
  const params = useSearchParams();
  const pathname = usePathname();

  const update = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(window.location.search);
      for (const [name, value] of Object.entries(changes)) {
        if (value === null) next.delete(name);
        else next.set(name, value);
      }
      const query = next.toString();
      window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
    },
    [pathname],
  );

  return { params, update };
}

/** The period on screen: from the URL when it names a real one, else today's. */
export function usePeriodFromUrl(ahead: number): {
  period: PeriodRef;
  bounds: PeriodBounds;
  setPeriod: (next: PeriodRef) => void;
} {
  const { params, update } = useKpiUrl();
  const year = params.get("year");
  const number = params.get("period");

  const bounds = useMemo(() => periodBounds(ahead), [ahead]);
  const period = useMemo(() => parsePeriod(year, number, bounds) ?? currentPeriod(), [year, number, bounds]);

  const setPeriod = useCallback(
    (next: PeriodRef) => {
      const isToday = samePeriod(next, currentPeriod());
      // The chosen week belongs to the period being left.
      update({ year: isToday ? null : String(next.year), period: isToday ? null : String(next.period), week: null });
    },
    [update],
  );

  return { period, bounds, setPeriod };
}
