"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ShieldOff } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DraftShelf } from "@/lib/hooks/use-draft";
import { useKpiPeople, useKpiStores, usePeriodKpi, useScoreDisputes } from "@/lib/hooks/use-kpi";
import { useKpiAccess } from "@/lib/hooks/use-kpi-access";
import { useRefreshAfterSave } from "@/lib/hooks/use-kpi-refresh";
import { useKpiUrl, usePeriodFromUrl } from "@/lib/hooks/use-kpi-url";
import { useLocaleDir } from "@/lib/hooks/use-locale-dir";
import type { KpiError } from "@/lib/kpi/errors";
import { periodKey } from "@/lib/kpi/periods";
import { cn } from "@/lib/utils";
import type { PeriodKpiResponse, ScoreDispute } from "@/types/kpi.types";
import { KpiGuide } from "../guide/kpi-guide";
import { PANEL_GUIDE_ID, useManagementGuide } from "../guide/management-guide";
import { EstimateNotice } from "../shared/estimate-notice";
import { KpiPage, KpiPageHeader } from "../shared/kpi-page";
import { KpiErrorState, KpiLoading, KpiMessage, KpiRowsSkeleton } from "../shared/kpi-states";
import { KPI_ENTER } from "../shared/kpi-ui";
import { PeriodStepper } from "../shared/period-stepper";
import { RefreshButton } from "../shared/refresh-button";
import { KPI_TABS, KpiManagementContext, type KpiManagement, type KpiTab } from "./context";
import { DisputesTab } from "./disputes-tab";
import { FlexTab } from "./flex-tab";
import { ManagersTab } from "./managers-tab";
import { PaymentsTab } from "./payments-tab";
import { SetupTab } from "./setup-tab";
import { StoresTab } from "./stores-tab";

/** The next period can be opened too: its weeks and Doublers are set up before it starts. */
const PERIODS_AHEAD = 1;

export function KpiManagementPage() {
  return (
    <Suspense fallback={<ManagementSkeleton />}>
      <ManagementContent />
    </Suspense>
  );
}

const isTab = (value: string | null): value is KpiTab => KPI_TABS.includes(value as KpiTab);

function ManagementContent() {
  const t = useTranslations("kpi.management");
  const dir = useLocaleDir();
  const { params, update } = useKpiUrl();
  const { period, bounds, setPeriod } = usePeriodFromUrl(PERIODS_AHEAD);
  const { canManage } = useKpiAccess();
  const asked = params.get("tab");
  const tab: KpiTab = isTab(asked) ? asked : "managers";

  const kpi = usePeriodKpi(period, canManage);
  const waiting = useScoreDisputes(true, 1, canManage);
  const waitingCount = waiting.data?.total ?? 0;
  const people = useKpiPeople(canManage && (tab === "flex" || tab === "setup"));
  const { nameOf } = useKpiStores();

  const goTo = useCallback((next: KpiTab) => update({ tab: next === "managers" ? null : next }), [update]);

  const refreshPeriod = useRefreshAfterSave(kpi.refresh);

  // Deciding twenty disputes in a row must not load a whole period twenty times:
  // the numbers are only marked, and load once when a tab that shows them opens.
  const moved = useRef(false);
  const openTab = useRef(tab);
  const shownWeeks = useRef(kpi.data?.weeks);
  useEffect(() => {
    shownWeeks.current = kpi.data?.weeks;
  });
  const catchUp = useCallback(async () => {
    moved.current = false;
    // Still marked when it fails, so the next tab tries again.
    if (!(await refreshPeriod())) moved.current = true;
  }, [refreshPeriod]);
  const numbersMoved = useCallback(
    (weekStart: string) => {
      if (shownWeeks.current && !shownWeeks.current.some((week) => week.week_start === weekStart)) return;
      // A decision can come back after its tab was left: then the numbers are already on screen.
      if (openTab.current === "disputes") moved.current = true;
      else void catchUp();
    },
    [catchUp],
  );
  useEffect(() => {
    // Only when the tab really changed: a failed load must not try again on every render.
    if (openTab.current === tab) return;
    openTab.current = tab;
    if (tab !== "disputes" && moved.current) void catchUp();
  }, [tab, catchUp]);

  const [drafts] = useState<DraftShelf>(() => new Map());
  const reopen = useRef<ScoreDispute | null>(null);
  const refreshList = useRef<(() => Promise<KpiError | null>) | null>(null);
  const shared = useMemo<KpiManagement>(
    () => ({ period, kpi, people, waiting, goTo, storeName: nameOf, refreshPeriod, numbersMoved, drafts, refreshList, reopen }),
    [period, kpi, people, waiting, goTo, nameOf, refreshPeriod, numbersMoved, drafts],
  );
  const guide = useManagementGuide();

  // Only what the open tab shows: Disputes doesn't read the period, and three tabs have a list of their own.
  const { refresh: refreshKpi } = kpi;
  const { freshen: freshenWaiting } = waiting;
  const refreshTab = useCallback(async () => {
    const asked = [refreshList.current?.(), tab === "disputes" ? undefined : refreshKpi()];
    // The number on the Disputes tab, unless it was loaded in the last minute.
    freshenWaiting();
    if (tab !== "disputes") moved.current = false;
    const failure = (await Promise.all(asked)).find((error) => error) ?? null;
    if (failure && tab !== "disputes") moved.current = true;
    return failure;
  }, [tab, refreshKpi, freshenWaiting]);

  // On a phone the six tabs don't all fit: keep the open one in view.
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const open = strip?.querySelector<HTMLElement>('[data-state="active"]');
    if (!strip || !open) return;
    const [box, item] = [strip.getBoundingClientRect(), open.getBoundingClientRect()];
    strip.scrollBy({ left: item.left + item.width / 2 - (box.left + box.width / 2), behavior: "smooth" });
    // The count on Disputes arrives later and makes the strip wider.
  }, [tab, waitingCount]);

  if (!canManage) {
    return (
      <KpiPage>
        <KpiPageHeader title={t("title")} description={t("description")} />
        <KpiMessage icon={ShieldOff} title={t("noAccess.title")} body={t("noAccess.body")} />
      </KpiPage>
    );
  }

  return (
    <KpiManagementContext.Provider value={shared}>
      <KpiPage>
        <KpiPageHeader title={t("title")} description={t("description")}>
          {tab === "disputes" ? (
            // Disputes aren't tied to a period: a switcher would do nothing here.
            <div className="flex h-13 min-w-0 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-foreground/20 px-5 text-center leading-tight @[640px]/kpi:min-w-62">
              <span className="font-semibold">{t("allPeriods")}</span>
              <span className="text-xs text-muted-foreground">{t("allPeriodsHint")}</span>
            </div>
          ) : (
            <PeriodStepper period={period} bounds={bounds} weeks={kpi.data?.weeks} onChange={setPeriod} guideId="kpi-period" />
          )}
          <RefreshButton onRefresh={refreshTab} busy={tab !== "disputes" && (kpi.loading || kpi.refreshing)} />
          <KpiGuide entries={guide} tab={tab} onTab={goTo} />
        </KpiPageHeader>

        <Tabs value={tab} onValueChange={(next) => isTab(next) && goTo(next)} dir={dir} className="min-w-0 gap-5">
          <div className="no-scrollbar overflow-x-auto rounded-lg" data-guide-id="kpi-tabs" ref={stripRef}>
            <TabsList className="flex h-auto w-max gap-1 rounded-lg bg-foreground/8 p-1 dark:bg-muted">
              {KPI_TABS.map((name) => (
                <TabsTrigger
                  key={name}
                  value={name}
                  className="h-10 flex-none rounded-md px-4 text-sm transition-[color,background-color,box-shadow] duration-200 data-[state=active]:bg-card data-[state=active]:font-semibold dark:data-[state=active]:bg-foreground/15"
                >
                  {t(`tabs.${name}`)}
                  {name === "disputes" && waitingCount > 0 && (
                    <span
                      key={waitingCount}
                      className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums motion-safe:animate-in motion-safe:zoom-in-75"
                    >
                      {waitingCount}
                      <span className="sr-only"> {t("waitingBadge")}</span>
                    </span>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <div data-guide-id={PANEL_GUIDE_ID} className="min-w-0">
            <Panel name="managers">
              <WithPeriod scores>{(data) => <ManagersTab data={data} />}</WithPeriod>
            </Panel>
            <Panel name="stores">
              <WithPeriod scores>{(data) => <StoresTab data={data} />}</WithPeriod>
            </Panel>
            <Panel name="disputes">
              <DisputesTab />
            </Panel>
            <Panel name="flex">
              <WithPeriod scores>{(data) => <FlexTab key={periodKey(period)} data={data} />}</WithPeriod>
            </Panel>
            <Panel name="setup">
              <WithPeriod>{(data) => <SetupTab key={periodKey(period)} data={data} />}</WithPeriod>
            </Panel>
            <Panel name="payments">
              <WithPeriod>{(data) => <PaymentsTab key={periodKey(period)} data={data} />}</WithPeriod>
            </Panel>
          </div>
        </Tabs>
      </KpiPage>
    </KpiManagementContext.Provider>
  );
}

function Panel({ name, children }: { name: KpiTab; children: ReactNode }) {
  return (
    <TabsContent value={name} className={cn("min-w-0", KPI_ENTER)}>
      {children}
    </TabsContent>
  );
}

/**
 * Five tabs read the same load: while it runs or fails, they say so in the same way.
 * `scores`: the tab shows points, so it also says when they are estimates (Payments says it itself).
 */
function WithPeriod({ scores = false, children }: { scores?: boolean; children: (data: PeriodKpiResponse) => ReactNode }) {
  const t = useTranslations("kpi.management");
  return (
    <KpiManagementContext.Consumer>
      {(shared) => {
        if (!shared) return null;
        const { kpi } = shared;
        if (kpi.error) return <KpiErrorState error={kpi.error} onRetry={kpi.retry} />;
        if (!kpi.data) {
          return (
            <KpiLoading className="flex flex-col gap-3">
              <p className="text-[13px] text-muted-foreground">{t("slow")}</p>
              <KpiRowsSkeleton rows={8} />
            </KpiLoading>
          );
        }
        return (
          <div className={cn("min-w-0 transition-opacity duration-300", kpi.refreshing && "opacity-80")} aria-busy={kpi.refreshing}>
            {scores && kpi.data.final_labor_unavailable && <EstimateNotice className="mb-4" />}
            {children(kpi.data)}
          </div>
        );
      }}
    </KpiManagementContext.Consumer>
  );
}

function ManagementSkeleton() {
  return (
    <KpiPage>
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-12 w-full max-w-xl" />
      <KpiRowsSkeleton rows={8} />
    </KpiPage>
  );
}
