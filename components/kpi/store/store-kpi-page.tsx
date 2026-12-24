"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, CalendarClock, CalendarX2, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useKpiStores, useStoreKpi } from "@/lib/hooks/use-kpi";
import { useKpiAccess } from "@/lib/hooks/use-kpi-access";
import { useRefreshAfterSave } from "@/lib/hooks/use-kpi-refresh";
import { useKpiUrl, usePeriodFromUrl } from "@/lib/hooks/use-kpi-url";
import { disputeFor } from "@/lib/kpi/disputes";
import { shortDay } from "@/lib/kpi/format";
import { comparePeriods, hasBegun, stepPeriod } from "@/lib/kpi/periods";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { cn } from "@/lib/utils";
import type { KpiWeek, ScoreDispute, StoreKpiResponse } from "@/types/kpi.types";
import { KpiGuide } from "../guide/kpi-guide";
import { useStoreKpiGuide } from "../guide/store-kpi-guide";
import { EstimateNotice } from "../shared/estimate-notice";
import { KpiPage, KpiPageHeader } from "../shared/kpi-page";
import { KpiErrorState, KpiLoading, KpiMessage, KpiRowsSkeleton } from "../shared/kpi-states";
import { KPI_CONTROL } from "../shared/kpi-ui";
import { PeriodStepper } from "../shared/period-stepper";
import { RefreshButton } from "../shared/refresh-button";
import { DisputeDialog } from "./dispute-dialog";
import { WeekBreakdown, type DisputeTarget } from "./week-breakdown";
import { WeekDisputes } from "./week-disputes";
import { WeeksSummary } from "./weeks-summary";

export function StoreKpiPage() {
  return (
    <Suspense fallback={<StoreKpiSkeleton />}>
      <StoreKpiContent />
    </Suspense>
  );
}

/** The newest week that has a score; before any has, the one that is running. */
function openingWeek({ weeks, store }: StoreKpiResponse): KpiWeek | null {
  const scored = new Set(store.weeks.filter((week) => week.final_score !== null).map((week) => week.week_start));
  return weeks.findLast((week) => scored.has(week.week_start)) ?? weeks.find((week) => !week.is_over) ?? weeks[0] ?? null;
}

/**
 * Which store: the one chosen in the sidebar, or the one a link names
 * (`?store=`, from KPI management). Choosing another in the sidebar takes over.
 */
function useShownStore() {
  const { params, update } = useKpiUrl();
  const selected = useSelectedStoreStore((s) => s.selectedStore);
  const { stores } = useKpiStores();
  const linked = params.get("store");

  const before = useRef(selected?.storeId ?? null);
  useEffect(() => {
    const now = selected?.storeId ?? null;
    if (before.current && now && now !== before.current) update({ store: null, week: null });
    before.current = now ?? before.current;
  }, [selected?.storeId, update]);

  return useMemo(() => {
    if (linked) {
      const known = stores.find((store) => store.number === linked);
      return { number: linked, id: known?.id ?? null, name: known?.name ?? null, linked: true };
    }
    if (!selected) return null;
    return { number: selected.storeId, id: selected.id, name: selected.name, linked: false };
  }, [linked, selected, stores]);
}

function StoreKpiContent() {
  const t = useTranslations("kpi.store");
  const locale = useLocale();
  const { params, update } = useKpiUrl();
  const store = useShownStore();
  const access = useKpiAccess();
  // Management opens one period ahead, and its links to a store must land on that same period.
  const { period, bounds, setPeriod } = usePeriodFromUrl(store?.linked && access.canManage ? 1 : 0);
  const kpi = useStoreKpi(store?.number ?? null, period);
  const [target, setTarget] = useState<DisputeTarget | null>(null);
  const [justSent, setJustSent] = useState<number | null>(null);

  const data = kpi.data;
  const wanted = params.get("week");
  const week = data ? (data.weeks.find((item) => item.week_start === wanted) ?? openingWeek(data)) : null;
  const scored = week ? data?.store.weeks.find((item) => item.week_start === week.week_start) : undefined;
  const hasScore = scored !== undefined && scored.final_score !== null;
  const canDispute = store !== null && store.id !== null && access.canDispute({ id: store.id, storeId: store.number });

  const { patch, latest } = kpi;
  const refreshAfterSave = useRefreshAfterSave(kpi.refresh);
  const onSent = useCallback(
    (dispute: ScoreDispute) => {
      // Shown at once, then the KPI is loaded again: a dispute can move the scores.
      setJustSent(dispute.id);
      patch((current) => ({
        ...current,
        store: {
          ...current.store,
          weeks: current.store.weeks.map((item) =>
            item.week_start === dispute.week_start ? { ...item, disputes: [dispute, ...item.disputes] } : item,
          ),
        },
      }), true);
      void refreshAfterSave();
    },
    [patch, refreshAfterSave],
  );
  /** Whether a dispute that was cut off reached the server after all. */
  const landed = useCallback(
    async (weekStart: string, line: string) => {
      try {
        const now = (await latest(0)).store.weeks.find((item) => item.week_start === weekStart);
        const found = now ? disputeFor(now, line) : null;
        if (found) setJustSent(found.id);
        return found !== null;
      } catch {
        return false;
      }
    },
    [latest],
  );

  const guide = useStoreKpiGuide();

  return (
    <KpiPage>
      {store?.linked && access.canManage && (
        <Link
          href={`/${locale}/dashboard/kpi-management?tab=stores&year=${period.year}&period=${period.period}`}
          className="-mb-2 inline-flex min-h-9 items-center gap-1.5 self-start rounded-md text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
          {t("backToManagement")}
        </Link>
      )}
      <KpiPageHeader
        title={t("title")}
        description={store ? t("description", { store: store.name ? `${store.name} (${store.number})` : store.number }) : t("descriptionNoStore")}
      >
        <PeriodStepper period={period} bounds={bounds} weeks={data?.weeks} onChange={setPeriod} guideId="kpi-period" />
        {store && <RefreshButton onRefresh={kpi.refresh} busy={kpi.loading || kpi.refreshing} />}
        <KpiGuide entries={guide} />
      </KpiPageHeader>

      {!store ? (
        <KpiMessage icon={Store} title={t("noStore.title")} body={t("noStore.body")} />
      ) : kpi.error ? (
        <KpiErrorState error={kpi.error} onRetry={kpi.retry} />
      ) : !data ? (
        <StoreKpiSkeletonBody />
      ) : !week ? (
        <KpiMessage icon={CalendarX2} title={t("noWeeks.title")} body={t("noWeeks.body")} />
      ) : (
        <div
          className={cn("flex min-w-0 flex-col gap-5 transition-opacity duration-300", kpi.refreshing && "opacity-80")}
          aria-busy={kpi.refreshing}
        >
          {data.final_labor_unavailable && <EstimateNotice />}
          <WeeksSummary kpi={data} selected={week.week_start} onSelect={(start) => update({ week: start })} />
          {hasScore ? (
            <>
              <WeekBreakdown week={week} scored={scored} canDispute={canDispute} onDispute={setTarget} />
              <WeekDisputes scored={scored} canDispute={canDispute} justSent={justSent} />
              {canDispute && <DisputeDialog store={store.number} week={week} target={target} onClose={() => setTarget(null)} onSent={onSent} landed={landed} />}
            </>
          ) : week.is_over ? (
            <KpiMessage icon={CalendarX2} title={t("notScored.title")} body={t("notScored.body")} />
          ) : (
            <KpiMessage
              key={week.week_start}
              icon={CalendarClock}
              title={hasBegun(week) ? t("running.title") : t("running.aheadTitle")}
              body={t("running.body", { date: shortDay(week.week_end, locale) })}
            >
              {data.store.weeks.length === 0 && comparePeriods(period, bounds.min) > 0 && (
                <Button variant="outline" className={cn(KPI_CONTROL, "bg-card")} onClick={() => setPeriod(stepPeriod(period, -1))}>
                  {t("running.previous")}
                </Button>
              )}
            </KpiMessage>
          )}
        </div>
      )}
    </KpiPage>
  );
}

function StoreKpiSkeletonBody() {
  return (
    <KpiLoading className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 rounded-lg border bg-card p-4 @[860px]/kpi:flex-row @[860px]/kpi:items-center">
        <div className="flex items-center gap-4 @[860px]/kpi:w-52 @[860px]/kpi:flex-col @[860px]/kpi:items-start">
          <Skeleton className="h-14 w-20" />
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="grid flex-1 grid-cols-4 gap-2">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-16 @[860px]/kpi:h-27" />
          ))}
        </div>
      </div>
      <KpiRowsSkeleton rows={7} />
    </KpiLoading>
  );
}

function StoreKpiSkeleton() {
  return (
    <KpiPage>
      <Skeleton className="h-9 w-48" />
      <StoreKpiSkeletonBody />
    </KpiPage>
  );
}
