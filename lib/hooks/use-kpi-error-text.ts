"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import type { KpiError } from "@/lib/kpi/errors";

/**
 * A KPI failure in words. The backend's own sentence wins where it says what is
 * actually wrong (a refused form, Hiring not answering); for the rest a plain
 * sentence of ours is clearer than "Forbidden".
 */
export function useKpiErrorText(): (error: KpiError) => string {
  const t = useTranslations("kpi.errors");
  return useCallback(
    (error) => {
      switch (error.code) {
        case "VALIDATION":
        case "UNAVAILABLE":
          return error.serverMessage ?? t(`${error.code}.body`);
        case "RATE_LIMITED":
          return error.retryAfterSeconds
            ? t("RATE_LIMITED.seconds", { count: error.retryAfterSeconds })
            : t("RATE_LIMITED.body");
        default:
          return t(`${error.code}.body`);
      }
    },
    [t],
  );
}
