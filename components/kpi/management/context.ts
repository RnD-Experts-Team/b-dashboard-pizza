"use client";

import { createContext, useContext, useEffect, type RefObject } from "react";
import type { DraftShelf } from "@/lib/hooks/use-draft";
import type { KpiResource } from "@/lib/hooks/use-kpi-resource";
import type { KpiError } from "@/lib/kpi/errors";
import type { PeriodRef } from "@/lib/kpi/periods";
import type { DisputePage, KpiPerson, PeriodKpiResponse, ScoreDispute } from "@/types/kpi.types";

export const KPI_TABS = ["managers", "stores", "disputes", "flex", "setup", "payments"] as const;
export type KpiTab = (typeof KPI_TABS)[number];

/** What the tabs share: one load of the period serves all of them. */
export interface KpiManagement {
  period: PeriodRef;
  kpi: KpiResource<PeriodKpiResponse>;
  people: KpiResource<KpiPerson[]>;
  /** The first waiting disputes: one request for both the tab's badge and its list. */
  waiting: KpiResource<DisputePage>;
  goTo: (tab: KpiTab) => void;
  storeName: (number: string) => string;
  /** Load the numbers again after a save, and say so if they can't be. Resolves to whether they were. */
  refreshPeriod: () => Promise<boolean>;
  /** A decision moved this week's numbers: they load again when a tab next shows them. */
  numbersMoved: (weekStart: string) => void;
  /** Unfinished edits and notes, kept while another tab is open. */
  drafts: DraftShelf;
  /** Loads the open tab's own list again (disputes, suggestions, versions); empty on a tab without one. */
  refreshList: RefObject<(() => Promise<KpiError | null>) | null>;
  /** A decided dispute to open again when the Disputes tab next opens ("Change it"). */
  reopen: RefObject<ScoreDispute | null>;
}

export const KpiManagementContext = createContext<KpiManagement | null>(null);

export function useKpiManagement(): KpiManagement {
  const value = useContext(KpiManagementContext);
  if (!value) throw new Error("useKpiManagement needs KpiManagementContext");
  return value;
}

/** While this tab is open, the page's Refresh button also loads this list again. */
export function useRefreshableList(refresh: () => Promise<KpiError | null>): void {
  const { refreshList } = useKpiManagement();
  useEffect(() => {
    refreshList.current = refresh;
    return () => {
      if (refreshList.current === refresh) refreshList.current = null;
    };
  }, [refreshList, refresh]);
}
