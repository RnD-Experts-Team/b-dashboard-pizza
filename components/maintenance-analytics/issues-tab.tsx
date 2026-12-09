"use client";

import { useMemo, useState } from "react";
import type { ApexOptions } from "apexcharts";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Clock,
  Gauge,
  Grid3x3,
  ListChecks,
  Package,
  Repeat,
  Siren,
  Store as StoreIcon,
  TrendingUp,
  Wrench,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { CATEGORIES } from "@/components/dashboard-v1/category";
import { AnalyticsCard } from "@/components/maintenance-tickets/analytics/analytics-card";
import { KpiTile } from "@/components/maintenance-tickets/analytics/analytics-kpis";
import { useMaintenanceIssueAnalytics } from "@/lib/hooks/use-maintenance-analytics";
import { decimalOr0, formatMoney } from "@/lib/maintenance/money";
import { formatDateOnly } from "@/lib/utils/date-display";
import type { IssueCountRow, IssuesParams, MaintenanceIssueAnalytics } from "@/types/maintenance-system";
import { ChartCard, ChartEmpty, DataTable, FINANCE, ReactApexChart, useChartInk } from "./chart-kit";
import { RankedBars, type RankedRow } from "./ranked-bars";
import type { AnalyticsFilters } from "./use-analytics-filters";

const KPI_SKELETONS = 6;
const TREND_HEIGHT_PX = 280;
const BAR_RADIUS_PX = 3;
/** Rows of the store × issue grid shown before "Show all". */
const GRID_ROWS = 25;
/** Issues are the Operations colours; money keeps the Finance ramp. */
const [COUNT_DARK, COUNT_MID, COUNT_LIGHT] = CATEGORIES.operations.chartColors;
/** Reported this many times at one store: a repeat, shown in bold. */
const REPEAT_MIN = 2;
/** "2026-10-05" out of a timestamp. */
const ISO_DAY_LENGTH = 10;
/** Issue types table: "repeats at" and "last reported" are text. */
const TYPE_TEXT_TAIL = 2;
/** Store × issue grid: the store and the issue are text. */
const GRID_TEXT_HEAD = 2;

/** The numeric columns of a table: all but the first `leading` and the last `trailing` (text) ones. */
function numericColumns(head: readonly string[], leading = 1, trailing = 0): number[] {
  return head.map((_, i) => i).filter((i) => i >= leading && i < head.length - trailing);
}
const COUNT_TINT = "bg-sky-500/15 text-sky-600 dark:bg-sky-500/20 dark:text-sky-400";
const MONEY_TINT = "bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400";

const count = (v: number) => String(Math.round(v));
const money = (v: number | string | null | undefined) => formatMoney(decimalOr0(v));

/**
 * Issues (MAINTENANCE §6 `issues`): the problems REPORTED in the range, as a
 * whole and per issue type and store — how many, how many still open, how
 * fast they were fixed, what they cost (paid lines shared between issues,
 * uncovered inspection fees, parts used from storage) and which parts went
 * into them. Costs paid after the range still count for the issue.
 */
export function IssuesTab({ filters }: { filters: AnalyticsFilters }) {
  const t = useTranslations("maintenanceSystem");
  const params: IssuesParams = useMemo(
    () => ({
      from: filters.from,
      to: filters.to,
      stores: filters.stores.length ? filters.stores : undefined,
      issueIds: filters.issueIds.length ? filters.issueIds : undefined,
    }),
    [filters.from, filters.to, filters.stores, filters.issueIds],
  );
  const { report, isLoading, isRefreshing, error, refresh } = useMaintenanceIssueAnalytics(params);

  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label={t("analytics.loading")}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
          {Array.from({ length: KPI_SKELETONS }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div role="alert" className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
        <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
        <p className="max-w-sm text-sm text-muted-foreground">{error?.message ?? t("common.loadError")}</p>
        <Button variant="outline" onClick={() => void refresh()}>{t("common.retry")}</Button>
      </div>
    );
  }

  return (
    <div className={cn("@container space-y-6 transition-opacity duration-200", isRefreshing && "opacity-60")}>
      <IssueKpis report={report} />
      <IssueTrend report={report} />
      <IssueTypesTable report={report} />
      <div className="grid gap-6 @4xl:grid-cols-2">
        <RankedBars icon={Siren} title={t("analytics.issues.mostReported")} rows={report.byIssue.map((r) => ({ key: String(r.issueId ?? "other"), label: r.title, value: r.reported }))} color={COUNT_DARK} valueHead={t("analytics.issues.reported")} format={count} />
        <RankedBars icon={Banknote} title={t("analytics.issues.mostCostly")} rows={report.byIssue.map((r) => ({ key: String(r.issueId ?? "other"), label: r.title, value: decimalOr0(r.cost.total) }))} color={FINANCE[0]} valueHead={t("analytics.issues.cost")} />
      </div>
      <StoresTable report={report} />
      <div className="grid gap-6 @4xl:grid-cols-2">
        <RankedBars icon={StoreIcon} title={t("analytics.issues.storesByCount")} rows={report.byStore.map((r) => ({ key: r.store, label: r.store, value: r.reported }))} color={COUNT_MID} valueHead={t("analytics.issues.reported")} format={count} />
        <CostByType report={report} />
      </div>
      <StoreIssueGrid report={report} />
      <Breakdowns report={report} />
      <PartsTable report={report} />
    </div>
  );
}

/* ── KPI tiles ───────────────────────────────────────────────────────────── */

function IssueKpis({ report }: { report: MaintenanceIssueAnalytics }) {
  const t = useTranslations("maintenanceSystem.analytics.issues");
  const s = report.totals;
  const days = (d: number | null) => (d == null ? "—" : t("days", { days: d }));
  return (
    <div className="grid grid-cols-2 gap-4 @3xl:grid-cols-3 @6xl:grid-cols-6">
      <KpiTile kpi={{ label: t("reported"), value: s.reported, icon: Siren, tint: COUNT_TINT, note: t("reportedNote", { tickets: s.tickets, stores: s.stores, types: s.issueTypes }) }} />
      <KpiTile kpi={{ label: t("stillOpen"), value: s.open, icon: ListChecks, tint: COUNT_TINT, note: t("statusNote", { closed: s.closed, cancelled: s.cancelled }) }} />
      <KpiTile kpi={{ label: t("timeToClose"), value: days(s.avgDaysToClose), icon: Clock, tint: COUNT_TINT, note: t("medianNote", { median: days(s.medianDaysToClose) }) }} />
      <KpiTile kpi={{ label: t("totalCost"), value: money(s.costTotal), icon: Banknote, tint: MONEY_TINT, note: t("perIssueNote", { amount: s.costPerIssue == null ? "—" : money(s.costPerIssue) }) }} />
      <KpiTile kpi={{ label: t("parts"), value: money(s.partsValue), icon: Package, tint: MONEY_TINT, note: t("partsNote", { quantity: s.partsQuantity }) }} />
      <KpiTile kpi={{ label: t("repeats"), value: s.repeatPairs, icon: Repeat, tint: COUNT_TINT, note: t("repeatsNote") }} />
    </div>
  );
}

/* ── Reported vs closed ──────────────────────────────────────────────────── */

function periodLabel(period: string, by: "week" | "month"): string {
  return by === "month" ? formatDateOnly(`${period}-01`, "MMM yyyy") : formatDateOnly(period, "MMM d");
}

function IssueTrend({ report }: { report: MaintenanceIssueAnalytics }) {
  const t = useTranslations("maintenanceSystem.analytics.issues");
  const ink = useChartInk();
  const by = report.range.trendBy;
  const labels = report.trend.map((p) => periodLabel(p.period, by));
  const options: ApexOptions = useMemo(
    () => ({
      chart: { type: "bar", toolbar: { show: false }, fontFamily: "inherit", foreColor: ink.fore, animations: { enabled: false } },
      colors: [COUNT_DARK, COUNT_LIGHT],
      plotOptions: { bar: { columnWidth: "55%", borderRadius: BAR_RADIUS_PX, borderRadiusApplication: "end" } },
      dataLabels: { enabled: false },
      xaxis: { categories: labels, axisBorder: { show: false }, axisTicks: { show: false } },
      yaxis: { labels: { formatter: (v: number) => count(v) } },
      grid: { borderColor: ink.grid },
      legend: { position: "top", horizontalAlign: "left" },
      tooltip: { theme: ink.tooltip },
    }),
    [labels, ink],
  );
  const empty = report.trend.every((p) => p.reported === 0 && p.closed === 0);
  const trendHead = [t("period"), t("reported"), t("closed")];
  return (
    <ChartCard
      icon={TrendingUp}
      title={t("trendTitle")}
      description={t("trendHelp")}
      extra={<span className="text-xs text-muted-foreground">{by === "month" ? t("byMonth") : t("byWeek")}</span>}
      chart={() =>
        empty ? (
          <ChartEmpty>{t("nothing")}</ChartEmpty>
        ) : (
          <ReactApexChart
            type="bar"
            height={TREND_HEIGHT_PX}
            options={options}
            series={[
              { name: t("reported"), data: report.trend.map((p) => p.reported) },
              { name: t("closed"), data: report.trend.map((p) => p.closed) },
            ]}
          />
        )
      }
      table={() => (
        <DataTable
          head={trendHead}
          rows={report.trend.map((p, i) => [labels[i], p.reported, p.closed])}
          numeric={numericColumns(trendHead)}
        />
      )}
    />
  );
}

/* ── Every issue type, in full ───────────────────────────────────────────── */

function IssueTypesTable({ report }: { report: MaintenanceIssueAnalytics }) {
  const t = useTranslations("maintenanceSystem.analytics.issues");
  const days = (d: number | null) => (d == null ? "—" : t("days", { days: d }));
  const typesHead = [t("issueType"), t("reported"), t("open"), t("closed"), t("cancelled"), t("stores"), t("timeToClose"), t("labor"), t("inspection"), t("partsCost"), t("otherCosts"), t("cost"), t("perReport"), t("partsQty"), t("repeatsAt"), t("lastReported")];
  return (
    <AnalyticsCard icon={Wrench} title={t("typesTitle")} description={t("typesHelp")}>
      {report.byIssue.length === 0 ? (
        <ChartEmpty>{t("nothing")}</ChartEmpty>
      ) : (
        <DataTable
          head={typesHead}
          rows={report.byIssue.map((r) => [
            <span key="t" className="font-medium">{r.title}</span>,
            r.reported,
            r.open,
            r.closed,
            r.cancelled,
            r.stores,
            days(r.avgDaysToClose),
            money(r.cost.labor),
            money(r.cost.inspection),
            money(decimalOr0(r.cost.parts) + decimalOr0(r.cost.stockUsed)),
            money(decimalOr0(r.cost.gas) + decimalOr0(r.cost.fixed) + decimalOr0(r.cost.other)),
            <span key="c" className="font-semibold">{money(r.cost.total)}</span>,
            money(r.costPerReport),
            r.partsQuantity,
            r.repeatStores.length ? r.repeatStores.map((s) => `${s.store} ×${s.count}`).join(", ") : "—",
            formatDateOnly(r.lastReportedAt.slice(0, ISO_DAY_LENGTH), "MMM d, yyyy"),
          ])}
          numeric={numericColumns(typesHead, 1, TYPE_TEXT_TAIL)}
        />
      )}
    </AnalyticsCard>
  );
}

/* ── Every store ─────────────────────────────────────────────────────────── */

function StoresTable({ report }: { report: MaintenanceIssueAnalytics }) {
  const t = useTranslations("maintenanceSystem.analytics.issues");
  const days = (d: number | null) => (d == null ? "—" : t("days", { days: d }));
  const storesHead = [t("store"), t("reported"), t("open"), t("closed"), t("cancelled"), t("timeToClose"), t("partsCost"), t("cost"), t("topIssue")];
  return (
    <AnalyticsCard icon={StoreIcon} title={t("storesTitle")} description={t("storesHelp")}>
      {report.byStore.length === 0 ? (
        <ChartEmpty>{t("nothing")}</ChartEmpty>
      ) : (
        <DataTable
          head={storesHead}
          rows={report.byStore.map((r) => [
            <span key="s" className="font-medium">{r.store}</span>,
            r.reported,
            r.open,
            r.closed,
            r.cancelled,
            days(r.avgDaysToClose),
            money(r.partsValue),
            <span key="c" className="font-semibold">{money(r.costTotal)}</span>,
            t("topIssueValue", { title: r.topIssue.title, count: r.topIssue.count }),
          ])}
          numeric={numericColumns(storesHead, 1, 1)}
        />
      )}
    </AnalyticsCard>
  );
}

/* ── Where the money went ────────────────────────────────────────────────── */

function CostByType({ report }: { report: MaintenanceIssueAnalytics }) {
  const t = useTranslations("maintenanceSystem.analytics.issues");
  const c = report.costByType;
  const rows: RankedRow[] = [
    { key: "labor", label: t("labor"), value: decimalOr0(c.labor) },
    { key: "inspection", label: t("inspection"), value: decimalOr0(c.inspection) },
    { key: "parts", label: t("partsBought"), value: decimalOr0(c.parts) },
    { key: "stock", label: t("partsFromStorage"), value: decimalOr0(c.stockUsed) },
    { key: "gas", label: t("gas"), value: decimalOr0(c.gas) },
    { key: "fixed", label: t("fixed"), value: decimalOr0(c.fixed) },
    { key: "other", label: t("other"), value: decimalOr0(c.other) },
  ];
  return <RankedBars icon={Banknote} title={t("costByType")} description={t("costByTypeHelp")} rows={rows} color={FINANCE[1]} valueHead={t("cost")} sorted={false} />;
}

/* ── Store × issue ───────────────────────────────────────────────────────── */

function StoreIssueGrid({ report }: { report: MaintenanceIssueAnalytics }) {
  const t = useTranslations("maintenanceSystem");
  const [showAll, setShowAll] = useState(false);
  const rows = showAll ? report.matrix : report.matrix.slice(0, GRID_ROWS);
  const gridHead = [t("analytics.issues.store"), t("analytics.issues.issueType"), t("analytics.issues.reported"), t("analytics.issues.cost")];
  return (
    <AnalyticsCard icon={Grid3x3} title={t("analytics.issues.gridTitle")} description={t("analytics.issues.gridHelp")}>
      {report.matrix.length === 0 ? (
        <ChartEmpty>{t("analytics.issues.nothing")}</ChartEmpty>
      ) : (
        <div className="space-y-2">
          <DataTable
            head={gridHead}
            rows={rows.map((r) => [
              r.store,
              r.title,
              <span key="n" className={cn(r.count >= REPEAT_MIN && "font-semibold text-amber-700 dark:text-amber-400")}>{r.count}</span>,
              money(r.cost),
            ])}
            numeric={numericColumns(gridHead, GRID_TEXT_HEAD)}
          />
          {report.matrix.length > GRID_ROWS && (
            <Button variant="ghost" size="sm" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
              {showAll ? t("analytics.showTop", { count: GRID_ROWS }) : t("analytics.showAllRows", { count: report.matrix.length })}
            </Button>
          )}
        </div>
      )}
    </AnalyticsCard>
  );
}

/* ── Status, priority, impact, resolution ────────────────────────────────── */

function Breakdowns({ report }: { report: MaintenanceIssueAnalytics }) {
  const t = useTranslations("maintenanceSystem.analytics.issues");
  const rows = (list: IssueCountRow[]): RankedRow[] => list.map((r) => ({ key: r.value ?? "none", label: r.label, value: r.count }));
  return (
    <div className="grid gap-6 @4xl:grid-cols-2">
      <RankedBars icon={ListChecks} title={t("byStatus")} rows={rows(report.byStatus)} color={COUNT_DARK} valueHead={t("reported")} format={count} sorted={false} />
      <RankedBars icon={Gauge} title={t("byPriority")} rows={rows(report.byPriority)} color={COUNT_MID} valueHead={t("reported")} format={count} sorted={false} />
      <RankedBars icon={Siren} title={t("byImpact")} rows={rows(report.byImpact)} color={COUNT_LIGHT} valueHead={t("reported")} format={count} sorted={false} />
      <RankedBars icon={CheckCircle2} title={t("byResolution")} description={t("byResolutionHelp")} rows={rows(report.byResolution)} color={COUNT_DARK} valueHead={t("closed")} format={count} sorted={false} />
    </div>
  );
}

/* ── Parts ───────────────────────────────────────────────────────────────── */

function PartsTable({ report }: { report: MaintenanceIssueAnalytics }) {
  const t = useTranslations("maintenanceSystem.analytics.issues");
  const partsHead = [t("part"), t("partsQty"), t("cost"), t("onIssues"), t("mostUsedOn")];
  return (
    <AnalyticsCard icon={Package} title={t("partsTitle")} description={t("partsHelp")}>
      {report.parts.length === 0 ? (
        <ChartEmpty>{t("noParts")}</ChartEmpty>
      ) : (
        <DataTable
          head={partsHead}
          rows={report.parts.map((p) => [
            <span key="p" className="font-medium">{p.name}</span>,
            p.quantity,
            money(p.value),
            p.ticketIssues,
            p.topIssue.title ?? "—",
          ])}
          numeric={numericColumns(partsHead, 1, 1)}
        />
      )}
    </AnalyticsCard>
  );
}
