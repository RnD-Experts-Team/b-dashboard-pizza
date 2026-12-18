"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import type { ActionTarget } from "@/lib/perfect-day/day-story";
import { useDurationText } from "../use-when-text";

/** "3h 58m late", "due 13m ago", "in 36m": when the task the main button opens is, in words. */
export function useTargetWhen(): (target: ActionTarget) => string {
  const t = useTranslations("perfectDay.overview.when");
  const duration = useDurationText();
  return useCallback((target: ActionTarget) => t(target.kind, { duration: duration(target.minutes) }), [t, duration]);
}
