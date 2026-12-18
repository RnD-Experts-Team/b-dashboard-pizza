"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { MINUTES_PER_DAY, MINUTES_PER_HOUR } from "@/lib/perfect-day/constants";
import type { WhenInfo } from "@/lib/perfect-day/when";

/** "8m", "2h 10m", "3h", "2d": the units come from the `perfectDay.duration` messages. */
export function useDurationText(): (minutes: number) => string {
  const t = useTranslations("perfectDay.duration");
  return useCallback(
    (minutes: number) => {
      if (minutes >= MINUTES_PER_DAY) return t("days", { d: Math.floor(minutes / MINUTES_PER_DAY) });
      if (minutes >= MINUTES_PER_HOUR) {
        const h = Math.floor(minutes / MINUTES_PER_HOUR);
        const m = minutes % MINUTES_PER_HOUR;
        return m === 0 ? t("hours", { h }) : t("hoursMinutes", { h, m });
      }
      return t("minutes", { n: minutes });
    },
    [t],
  );
}

/** The row's "when" text ("due in 8m", "late by 12m", "done 10:32") in the user's language. */
export function useWhenText(): (info: WhenInfo) => string {
  const t = useTranslations("perfectDay.when");
  const duration = useDurationText();
  return useCallback(
    (info: WhenInfo) => t(info.key, { duration: duration(info.minutes ?? 0), time: info.time ?? "" }),
    [t, duration],
  );
}
