"use client";

import { useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, Clock, GraduationCap, MousePointerClick, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ApexOptions } from "apexcharts";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatScore } from "@/lib/courses/format";
import {
  CHART_STATUSES,
  STATUS_COLORS,
  byProgress,
  byStatus,
  byStore,
  overdueRows,
  type ChartStatus,
} from "@/lib/courses/report-groups";
import type { AudienceStore, ReportPersonRow, ReportSummary } from "@/types/courses.types";
import type { PeopleSelection } from "./report-people-dialog";

const ReactApexChart = dynamic(() => import("react-apexcharts"), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full" />,
});

/** The click handler Apex calls for a bar or slice. */
type PickEvent = (e: unknown, chart: unknown, config: { seriesIndex: number; dataPointIndex: number }) => void;

/**
 * The report of one course as charts instead of a table, in the style of the DSPR
 * cards: where everyone is (donut), how far along (columns), and how each store is
 * doing (stacked bars). Every bar and slice is clickable and opens the people behind
 * it. The big numbers come straight from the server's summary (they follow the store
 * filter); the charts count the people rows, so a click lists exactly who was counted.
 */
export function ReportCharts({
  rows,
  summary,
  stores,
  onPick,
}: {
  rows: ReportPersonRow[];
  summary: ReportSummary;
  stores: AudienceStore[] | null;
  onPick: (selection: PeopleSelection) => void;
}) {
  const t = useTranslations("courses.reports.charts");
  const ts = useTranslations("courses.reports.summary");
  const locale = useLocale();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);

  // The latest callback without rebuilding every chart's options on each render.
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  const statusLabel = (s: ChartStatus) => ts(s);
  const storeName = useMemo(() => {
    const map = new Map((stores ?? []).map((s) => [s.store_number, s.name || s.store_number]));
    return (code: string) => (code ? (map.get(code) ?? code) : t("noStore"));
  }, [stores, t]);

  const statusRows = useMemo(() => byStatus(rows), [rows]);
  const storeGroups = useMemo(() => byStore(rows), [rows]);
  const buckets = useMemo(() => byProgress(rows), [rows]);
  const overdue = useMemo(() => overdueRows(rows), [rows]);

  const fore = isDark ? "#a1a1aa" : "#71717a";
  const grid = isDark ? "#27272a" : "#e4e4e7";
  const base: ApexOptions = {
    chart: {
      fontFamily: "inherit",
      background: "transparent",
      foreColor: fore,
      toolbar: { show: false },
      animations: { enabled: true },
    },
    theme: { mode: isDark ? "dark" : "light" },
    grid: { borderColor: grid },
    legend: { fontSize: "11px", labels: { colors: fore }, markers: { size: 5 } },
    tooltip: { theme: isDark ? "dark" : "light" },
  };

  /* ── Donut: where everyone is ─────────────────────────────────────────── */
  const donutOptions: ApexOptions = {
    ...base,
    chart: {
      ...base.chart,
      type: "donut",
      events: {
        dataPointSelection: ((_e, _c, cfg) => {
          const status = CHART_STATUSES[cfg.dataPointIndex];
          if (status) pickRef.current({ title: statusLabel(status), people: statusRows[status] });
        }) as PickEvent,
      },
    },
    labels: CHART_STATUSES.map(statusLabel),
    colors: CHART_STATUSES.map((s) => STATUS_COLORS[s]),
    stroke: { width: 2, colors: [isDark ? "#09090b" : "#ffffff"] },
    dataLabels: { enabled: false },
    legend: { ...base.legend, position: "bottom" },
    plotOptions: {
      pie: {
        donut: {
          size: "70%",
          labels: {
            show: true,
            name: { show: true, fontSize: "11px", color: fore },
            value: { show: true, fontSize: "26px", fontWeight: 700, color: isDark ? "#fafafa" : "#18181b", formatter: (v) => number.format(Number(v)) },
            total: {
              show: true,
              label: ts("completion"),
              fontSize: "11px",
              color: fore,
              formatter: () => `${Math.round(summary.completion_percent)}%`,
            },
          },
        },
      },
    },
  };

  /* ── Columns: how far along ───────────────────────────────────────────── */
  const bucketLabels = buckets.map((b) => (b.from === b.to ? `${b.from}%` : `${b.from}–${b.to}%`));
  const bucketColors = buckets.map((b) => (b.to === 100 ? STATUS_COLORS.completed : b.to === 0 ? STATUS_COLORS.not_started : STATUS_COLORS.in_progress));
  const columnOptions: ApexOptions = {
    ...base,
    chart: {
      ...base.chart,
      type: "bar",
      events: {
        dataPointSelection: ((_e, _c, cfg) => {
          const b = buckets[cfg.dataPointIndex];
          if (b) pickRef.current({ title: `${t("spread.title")} · ${bucketLabels[cfg.dataPointIndex]}`, people: b.rows });
        }) as PickEvent,
      },
    },
    colors: bucketColors,
    plotOptions: { bar: { distributed: true, borderRadius: 4, columnWidth: "55%" } },
    dataLabels: { enabled: true, style: { fontSize: "11px" }, offsetY: -18 },
    legend: { show: false },
    xaxis: {
      categories: bucketLabels,
      labels: { style: { fontSize: "11px", colors: fore } },
      axisBorder: { color: grid },
      axisTicks: { color: grid },
    },
    yaxis: { labels: { formatter: (v) => number.format(Math.round(v)), style: { colors: fore } }, forceNiceScale: true },
    tooltip: { ...base.tooltip, y: { formatter: (v) => t("peopleCount", { count: v }) } },
  };

  /* ── Stacked bars: each store ─────────────────────────────────────────── */
  const storeOptions: ApexOptions = {
    ...base,
    chart: {
      ...base.chart,
      type: "bar",
      stacked: true,
      events: {
        dataPointSelection: ((_e, _c, cfg) => {
          const group = storeGroups[cfg.dataPointIndex];
          const status = CHART_STATUSES[cfg.seriesIndex];
          if (group && status) {
            pickRef.current({ title: `${storeName(group.code)} · ${statusLabel(status)}`, people: group.byStatus[status] });
          }
        }) as PickEvent,
      },
    },
    colors: CHART_STATUSES.map((s) => STATUS_COLORS[s]),
    plotOptions: { bar: { horizontal: true, barHeight: "62%", borderRadius: 3 } },
    dataLabels: { enabled: false },
    legend: { ...base.legend, position: "top", horizontalAlign: "left" },
    xaxis: {
      categories: storeGroups.map((g) => storeName(g.code)),
      labels: { formatter: (v) => number.format(Math.round(Number(v))), style: { colors: fore, fontSize: "10px" } },
      axisBorder: { color: grid },
      axisTicks: { color: grid },
    },
    yaxis: { labels: { style: { colors: fore, fontSize: "11px" }, maxWidth: 170 } },
    tooltip: { ...base.tooltip, shared: true, intersect: false, y: { formatter: (v) => t("peopleCount", { count: v }) } },
  };

  const kpis: { key: string; icon: LucideIcon; label: string; value: string; hint?: string; alert?: boolean; onClick?: () => void }[] = [
    { key: "assigned", icon: Users, label: ts("assigned"), value: number.format(summary.assigned) },
    {
      key: "overdue",
      icon: AlertTriangle,
      label: ts("overdue"),
      value: number.format(summary.overdue),
      hint: summary.overdue > 0 ? t("seeWho") : ts("overdueHint"),
      alert: summary.overdue > 0,
      onClick: summary.overdue > 0 ? () => onPick({ title: ts("overdue"), people: overdue }) : undefined,
    },
    {
      key: "onTime",
      icon: Clock,
      label: ts("onTime"),
      value: summary.completed > 0 ? `${Math.round(summary.on_time_percent)}%` : "—",
      hint: summary.completed > 0 ? ts("onTimeHint", { count: summary.completed_on_time, total: summary.completed }) : undefined,
    },
    {
      key: "quiz",
      icon: GraduationCap,
      label: ts("quizScore"),
      value: summary.average_quiz_score === null ? "—" : formatScore(summary.average_quiz_score, locale),
      hint: ts("quizScoreHint"),
    },
  ];

  const empty = rows.length === 0;
  const storeHeight = Math.max(160, storeGroups.length * 30 + 70);

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {kpis.map((k) => {
          const inner = (
            <>
              <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <k.icon className={cn("h-3 w-3", k.alert && "text-destructive")} aria-hidden />
                {k.label}
              </dt>
              <dd className={cn("mt-1.5 font-heading text-2xl font-bold leading-none tabular-nums", k.alert && "text-destructive")}>{k.value}</dd>
              {k.hint && <p className="mt-1 truncate text-xs text-muted-foreground">{k.hint}</p>}
            </>
          );
          return k.onClick ? (
            <button
              key={k.key}
              type="button"
              onClick={k.onClick}
              className="min-w-0 rounded-lg border bg-card px-3 py-2.5 text-start outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
            >
              {inner}
            </button>
          ) : (
            <div key={k.key} className="min-w-0 rounded-lg border bg-card px-3 py-2.5">
              {inner}
            </div>
          );
        })}
      </dl>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <MousePointerClick className="h-3.5 w-3.5" aria-hidden />
        {t("clickHint")}
      </p>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ChartCard title={t("status.title")} hint={t("status.hint")}>
          {empty ? <NoData /> : <ReactApexChart key={`d-${isDark}`} options={donutOptions} series={CHART_STATUSES.map((s) => statusRows[s].length)} type="donut" height={300} />}
        </ChartCard>
        <ChartCard title={t("spread.title")} hint={t("spread.hint")}>
          {empty ? (
            <NoData />
          ) : (
            <ReactApexChart key={`c-${isDark}`} options={columnOptions} series={[{ name: t("people"), data: buckets.map((b) => b.rows.length) }]} type="bar" height={300} />
          )}
        </ChartCard>
      </div>

      <ChartCard title={t("stores.title")} hint={t("stores.hint")}>
        {empty ? (
          <NoData />
        ) : (
          <ReactApexChart
            key={`s-${isDark}-${storeGroups.length}`}
            options={storeOptions}
            series={CHART_STATUSES.map((s) => ({ name: statusLabel(s), data: storeGroups.map((g) => g.byStatus[s].length) }))}
            type="bar"
            height={storeHeight}
          />
        )}
      </ChartCard>
    </div>
  );
}

function ChartCard({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <Card className="gap-0 py-2">
      <CardHeader className="px-4 pb-1">
        <CardTitle className="font-heading text-sm font-semibold">{title}</CardTitle>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardHeader>
      <CardContent className="px-3 pb-0 [&_.apexcharts-bar-area]:cursor-pointer [&_.apexcharts-pie-area]:cursor-pointer">
        {children}
      </CardContent>
    </Card>
  );
}

function NoData() {
  const t = useTranslations("courses.reports.charts");
  return <p className="py-16 text-center text-sm text-muted-foreground">{t("noData")}</p>;
}
