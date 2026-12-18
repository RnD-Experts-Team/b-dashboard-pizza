"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import type { TaskCategory } from "@/types/perfect-day.types";

/** "Cleaning", "Cash"…: the area's name in the user's language. */
export function useAreaName(): (category: TaskCategory) => string {
  const t = useTranslations("perfectDay.overview.areas");
  return useCallback((category: TaskCategory) => t(category), [t]);
}
