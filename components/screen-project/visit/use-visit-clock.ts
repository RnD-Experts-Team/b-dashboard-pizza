"use client";

import { useEffect, useState } from "react";
import { useScreenVisitStore } from "@/lib/store/screen-visit.store";

const MS_PER_SECOND = 1_000;
const SECONDS_PER_MINUTE = 60;
/** Seconds are shown with two digits: 5 → "05". */
const SECONDS_DIGITS = 2;
const TICK_MS = MS_PER_SECOND;

export interface VisitClock {
  /** Whole seconds left, rounded up (0 at the deadline). null with no visit. */
  secondsLeft: number | null;
  /** In the last extend window: the Extend button is offered. */
  canExtend: boolean;
}

/** The running visit's countdown, re-rendering every second while there is one. */
export function useVisitClock(): VisitClock {
  const visit = useScreenVisitStore((s) => s.visit);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!visit) return;
    const tick = () => setNow(Date.now());
    // Right away (a new or extended visit), then every second.
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, TICK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [visit]);

  if (!visit) return { secondsLeft: null, canExtend: false };
  const msLeft = Math.max(0, visit.endsAt - now);
  return {
    secondsLeft: Math.ceil(msLeft / MS_PER_SECOND),
    canExtend: msLeft > 0 && msLeft <= visit.extendWindowMs,
  };
}

/** 125 → "2:05". */
export function formatClock(seconds: number): string {
  const m = Math.floor(seconds / SECONDS_PER_MINUTE);
  const s = seconds % SECONDS_PER_MINUTE;
  return `${m}:${String(s).padStart(SECONDS_DIGITS, "0")}`;
}
