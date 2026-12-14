"use client";

import { useEffect } from "react";
import { useScreenVisitStore } from "@/lib/store/screen-visit.store";
import { playSfx } from "@/lib/uisfx/play";

/**
 * Enforces the running visit's deadline on every page: at `endsAt` it marks the visit
 * expired (the Screens page and the mini-player disconnect on that), and when the last
 * extend window opens it plays the warning sound once, so someone in another app hears it.
 * Mounted once, inside the global mini-player overlay. Renders nothing.
 */
export function ScreenVisitWatcher() {
  const visit = useScreenVisitStore((s) => s.visit);
  const markExpired = useScreenVisitStore((s) => s.markExpired);

  useEffect(() => {
    if (!visit) return;
    const now = Date.now();
    const timers: ReturnType<typeof setTimeout>[] = [];

    timers.push(setTimeout(markExpired, Math.max(0, visit.endsAt - now)));

    const windowOpensIn = visit.endsAt - visit.extendWindowMs - now;
    if (windowOpensIn > 0) {
      timers.push(setTimeout(() => playSfx("warning"), windowOpensIn));
    }

    return () => timers.forEach(clearTimeout);
  }, [visit, markExpired]);

  return null;
}
