"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { CalendarOff, CalendarRange, Gauge, LayoutList, MessageSquareWarning, Receipt, RefreshCw, Settings2, Store, Users } from "lucide-react";
import type { KpiTab } from "../management/context";
import type { KpiGuideEntry } from "./kpi-guide";

/** Wraps every tab's content and is always on the page, so a tab step has something to point at. */
export const PANEL_GUIDE_ID = "kpi-panel";

/** The tour of KPI management: it opens each tab as it gets to it. Update it together with the page. */
export function useManagementGuide(): KpiGuideEntry[] {
  const t = useTranslations("kpi.guide.management");
  return useMemo<KpiGuideEntry[]>(() => {
    const tabStep = (tab: KpiTab, icon: KpiGuideEntry["step"]["icon"], more = false): KpiGuideEntry => ({
      tab,
      step: {
        id: PANEL_GUIDE_ID,
        icon,
        title: t(`${tab}.title`),
        description: t(`${tab}.body`),
        bullets: [t(`${tab}.b1`), t(`${tab}.b2`), ...(more ? [t(`${tab}.b3`)] : [])],
        placement: "top",
      },
    });
    return [
      {
        // Starts on Managers: the period switcher of the next step isn't on every tab.
        tab: "managers",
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
      { tab: "managers", step: { id: "kpi-period", icon: CalendarRange, title: t("period.title"), description: t("period.body"), placement: "bottom" } },
      { tab: "managers", step: { id: "kpi-refresh", icon: RefreshCw, title: t("refresh.title"), description: t("refresh.body"), placement: "bottom" } },
      { tab: "managers", step: { id: "kpi-tabs", icon: LayoutList, title: t("tabs.title"), description: t("tabs.body"), placement: "bottom" } },
      tabStep("managers", Users, true),
      tabStep("stores", Store),
      tabStep("disputes", MessageSquareWarning),
      tabStep("flex", CalendarOff),
      tabStep("setup", Settings2, true),
      tabStep("payments", Receipt, true),
    ];
  }, [t]);
}
