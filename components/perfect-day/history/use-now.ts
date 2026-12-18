"use client";

import { useEffect, useState } from "react";
import { MS_PER_MINUTE } from "@/lib/perfect-day/constants";

/** The clock as milliseconds, moved on every minute, so an open task turns overdue while the tab is open. */
export function useNow(): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), MS_PER_MINUTE);
    return () => window.clearInterval(timer);
  }, []);
  return nowMs;
}
