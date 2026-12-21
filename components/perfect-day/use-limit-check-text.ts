"use client";

import type { LimitCheck } from "@/types/perfect-day.types";
import { useLimitWords } from "./use-limit-words";

/** "Over/short −$12.40 · limit ±$5.00": what a pos_limit task is about, on one line; "" for other tasks. */
export function useLimitCheckText(): (check: LimitCheck | null | undefined) => string {
  const words = useLimitWords();
  return (check) => {
    if (!check) return "";
    const metric = words.metricName(check.metric, check.label);
    return words.missLine(metric, words.value(check.value, check.unit), words.limit(check.limit, check.unit, check.comparison));
  };
}
