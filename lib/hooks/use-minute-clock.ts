"use client";

import { useSyncExternalStore } from "react";

/**
 * `Date.now()`, refreshed once a minute, SHARED by every component that asks.
 *
 * A list of forty tasks that each show "due in 42 min" would otherwise start
 * forty timers; here there is one interval, started with the first subscriber
 * and stopped with the last.
 */
const TICK_MS = 60_000;

const listeners = new Set<() => void>();
let snapshot = Date.now();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    // The module may have been loaded long before the first subscriber.
    snapshot = Date.now();
    timer = setInterval(() => {
      snapshot = Date.now();
      listeners.forEach((l) => l());
    }, TICK_MS);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function useMinuteClock(): number {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot
  );
}
