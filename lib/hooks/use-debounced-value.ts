"use client";

import { useEffect, useState } from "react";

/** A copy of `value` that follows it after `ms` of quiet (search boxes: one request per pause). */
export function useDebouncedValue<T>(value: T, ms: number): T {
  const [state, setState] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setState(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return state;
}
