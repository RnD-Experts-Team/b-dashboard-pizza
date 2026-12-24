"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { CalendarRange, Gauge, ListChecks, MessageSquareWarning, RefreshCw, Rows3, ShieldAlert, Trophy } from "lucide-react";
import type { KpiGuideEntry } from "./kpi-guide";

/** The tour of the Store KPI page. Update it together with the page. */
export function useStoreKpiGuide(): KpiGuideEntry[] {
  const t = useTranslations("kpi.guide.store");
  return useMemo<KpiGuideEntry[]>(
    () => [
      {
        step: {
          id: "kpi-intro",
          icon: Gauge,
          title: t("intro.title"),
          description: t("intro.body"),
          bullets: [t("intro.b1"), t("intro.b2"), t("intro.b3")],
          placement: "bottom",
          noHighlight: true,
        },
      },
      { step: { id: "kpi-period", icon: CalendarRange, title: t("period.title"), description: t("period.body"), placement: "bottom" } },
      { step: { id: "kpi-refresh", icon: RefreshCw, title: t("refresh.title"), description: t("refresh.body"), placement: "bottom" } },
      { step: { id: "kpi-number", icon: Trophy, title: t("number.title"), description: t("number.body"), placement: "bottom" } },
      {
        step: {
          id: "kpi-weeks",
          icon: Rows3,
          title: t("weeks.title"),
          description: t("weeks.body"),
          bullets: [t("weeks.b1"), t("weeks.b2"), t("weeks.b3"), t("weeks.b4")],
          placement: "bottom",
        },
      },
      {
        step: {
          id: "kpi-breakdown",
          icon: ListChecks,
          title: t("breakdown.title"),
          description: t("breakdown.body"),
          bullets: [t("breakdown.b1"), t("breakdown.b2"), t("breakdown.b3")],
          placement: "top",
        },
      },
      { step: { id: "kpi-penalty", icon: ShieldAlert, title: t("penalty.title"), description: t("penalty.body"), placement: "top" } },
      {
        step: { id: "kpi-disputes", icon: MessageSquareWarning, title: t("disputes.title"), description: t("disputes.body"), placement: "top" },
      },
    ],
    [t],
  );
}
