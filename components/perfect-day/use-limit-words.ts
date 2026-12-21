"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatLimit, formatMetricValue, type LimitComparisonKind, type LimitUnit } from "@/lib/perfect-day/limit";

export interface LimitWords {
  /** The metric's name in the reader's language; the server's English label for a metric this list doesn't know. */
  metricName: (key: string, fallback: string) => string;
  /** What the metric is, in the reader's language; the server's text for a metric this list doesn't know. */
  metricHelp: (key: string, fallback: string | null) => string;
  /** "Over/short is beyond ±$5.00": the condition a pos_limit trigger checks. */
  condition: (metric: string, comparison: LimitComparisonKind, limit: number | string | null, unit: LimitUnit) => string;
  value: (value: number | string | null, unit: LimitUnit) => string;
  limit: (limit: number | string | null, unit: LimitUnit, comparison: LimitComparisonKind) => string;
  /** "Over/short −$12.40 · limit ±$5.00". */
  missLine: (metric: string, value: string, limit: string) => string;
}

/** The words of "yesterday's number missed its limit", shared by setup and the store's task. */
export function useLimitWords(): LimitWords {
  const t = useTranslations("perfectDay.limit");
  const locale = useLocale();
  const metricName = (key: string, fallback: string): string => (t.has(`metric.${key}`) ? t(`metric.${key}`) : fallback || key);
  const limit = (value: number | string | null, unit: LimitUnit, comparison: LimitComparisonKind): string => formatLimit(value, unit, comparison, locale);
  return {
    metricName,
    metricHelp: (key, fallback) => (t.has(`help.${key}`) ? t(`help.${key}`) : (fallback ?? "")),
    condition: (metric, comparison, value, unit) => t(`condition.${comparison}`, { metric, limit: limit(value, unit, comparison) }),
    value: (value, unit) => formatMetricValue(value, unit, locale),
    limit,
    missLine: (metric, value, limitText) => t("miss", { metric, value, limit: limitText }),
  };
}
