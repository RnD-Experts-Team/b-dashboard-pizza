"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { KpiError } from "@/lib/kpi/errors";
import { useKpiErrorText } from "./use-kpi-error-text";

const STAYS_MS = 15_000;

/**
 * Loads the numbers again after a save. When that fails the save still stands, so
 * it is said out loud, with another try: the page is showing the numbers from before.
 * Resolves to false then, so nobody calls the page up to date.
 */
export function useRefreshAfterSave(refresh: () => Promise<KpiError | null>): () => Promise<boolean> {
  const t = useTranslations("kpi.common");
  const errorText = useKpiErrorText();
  return useCallback(async () => {
    const attempt = async () => {
      const failure = await refresh();
      if (!failure) return true;
      toast.warning(t("staleTitle"), {
        description: errorText(failure),
        action: { label: t("tryAgain"), onClick: () => void attempt() },
        duration: STAYS_MS,
      });
      return false;
    };
    return attempt();
  }, [refresh, t, errorText]);
}
