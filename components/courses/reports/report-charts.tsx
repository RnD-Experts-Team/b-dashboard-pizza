"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useTheme } from "next-themes";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, BarChart3, Clock, GraduationCap, Info, MousePointerClick, Table2, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ApexOptions } from "apexcharts";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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

/** The shortest axis a bar chart gets (people). Below it a lone person would fill the chart. */
const SMALL_SCALE = 5;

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
  self,
  onPick,
}: {
  rows: ReportPersonRow[];
  summary: ReportSummary;
  stores: AudienceStore[] | null;
  /** The self-started tab: the first card counts those people, not assigned ones. */
  self?: boolean;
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
    // The legend carries the counts, so the slices need no hovering to be read.
    legend: {
      ...base.legend,
      position: "bottom",
      formatter: (name: string, opts?: { seriesIndex: number; w: { globals: { series: number[] } } }) =>
        opts ? `${name} · ${number.format(opts.w.globals.series[opts.seriesIndex] ?? 0)}` : name,
    },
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
              // "1 / 46" says more than a bare "2%" when most people have not started.
              label: `${ts("completed")} · ${Math.round(summary.completion_percent)}%`,
              fontSize: "11px",
              color: fore,
              formatter: () => `${number.format(summary.completed)} / ${number.format(summary.assigned)}`,
            },
          },
        },
      },
    },
  };

  /* ── Columns: how far along ───────────────────────────────────────────── */
  // The 0% column is usually everyone who hasn't started and dwarfs every other column
  // (44 next to 1 and 1), so it is taken out of the chart and offered as a line under
  // it. When EVERYONE is at 0% there is nothing else to show, so the full chart stays.
  const zeroBucket = buckets.find((b) => b.to === 0);
  const othersCount = buckets.reduce((sum, b) => sum + (b.to === 0 ? 0 : b.rows.length), 0);
  const splitZero = Boolean(zeroBucket && zeroBucket.rows.length > 0 && othersCount > 0);
  const chartBuckets = splitZero ? buckets.filter((b) => b.to !== 0) : buckets;
  const bucketLabels = chartBuckets.map((b) => (b.from === b.to ? `${b.from}%` : `${b.from}–${b.to}%`));
  const bucketColors = chartBuckets.map((b) => (b.to === 100 ? STATUS_COLORS.completed : b.to === 0 ? STATUS_COLORS.not_started : STATUS_COLORS.in_progress));
  const columnOptions: ApexOptions = {
    ...base,
    chart: {
      ...base.chart,
      type: "bar",
      events: {
        dataPointSelection: ((_e, _c, cfg) => {
          const b = chartBuckets[cfg.dataPointIndex];
          if (b) pickRef.current({ title: `${t("spread.title")} · ${bucketLabels[cfg.dataPointIndex]}`, people: b.rows });
        }) as PickEvent,
      },
    },
    colors: bucketColors,
    plotOptions: { bar: { distributed: true, borderRadius: 4, columnWidth: "55%" } },
    // An empty column says nothing; its "0" only adds clutter.
    dataLabels: { enabled: true, style: { fontSize: "11px" }, offsetY: -18, formatter: (v) => (Number(v) === 0 ? "" : number.format(Number(v))) },
    legend: { show: false },
    xaxis: {
      categories: bucketLabels,
      labels: { style: { fontSize: "11px", colors: fore } },
      axisBorder: { color: grid },
      axisTicks: { color: grid },
    },
    // With only a few people the axis would end at 1 and a single person would fill the
    // whole column. A floor of 5 keeps the scale honest: one person is a fifth of it.
    yaxis: {
      labels: { formatter: (v) => number.format(Math.round(v)), style: { colors: fore } },
      ...(Math.max(0, ...chartBuckets.map((b) => b.rows.length)) < SMALL_SCALE
        ? { min: 0, max: SMALL_SCALE, tickAmount: SMALL_SCALE, forceNiceScale: false }
        : { forceNiceScale: true }),
    },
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
      // Same floor as the columns: a store with one person is not a full-width bar.
      ...(Math.max(0, ...storeGroups.map((g) => g.rows.length)) < SMALL_SCALE ? { min: 0, max: SMALL_SCALE, tickAmount: SMALL_SCALE } : {}),
    },
    yaxis: { labels: { style: { colors: fore, fontSize: "11px" }, maxWidth: 170 } },
    tooltip: { ...base.tooltip, shared: true, intersect: false, y: { formatter: (v) => t("peopleCount", { count: v }) } },
  };

  type Kpi = { key: string; icon: LucideIcon; label: string; value: string; hint?: string; help: string; alert?: boolean; onClick?: () => void };
  const overdueKpi = (count: number): Kpi => ({
    key: "overdue",
    icon: AlertTriangle,
    label: ts("overdue"),
    value: number.format(count),
    hint: count > 0 ? t("seeWho") : ts("overdueHint"),
    help: ts("help.overdue"),
    alert: count > 0,
    onClick: count > 0 ? () => onPick({ title: ts("overdue"), people: overdue }) : undefined,
  });
  // Of the people who FINISHED, how many did so by the due date. It is not about
  // the overdue ones (they have not finished), so the label and hint say so.
  const onTimeKpi = (percent: number, onTime: number): Kpi => ({
    key: "onTime",
    icon: Clock,
    label: ts("onTime"),
    value: summary.completed > 0 ? `${Math.round(percent)}%` : "—",
    hint: summary.completed > 0 ? ts("onTimeHint", { count: onTime, total: summary.completed }) : ts("onTimeNone"),
    help: ts("help.onTime"),
  });

  const kpis: Kpi[] = [
    {
      key: "assigned",
      icon: Users,
      label: ts(self ? "selfStarted" : "assigned"),
      value: number.format(summary.assigned),
      help: ts(self ? "help.selfStarted" : "help.assigned"),
    },
    // No due date (self-started): the server sends `null`, and neither card exists.
    ...(summary.overdue === null ? [] : [overdueKpi(summary.overdue)]),
    ...(summary.on_time_percent === null ? [] : [onTimeKpi(summary.on_time_percent, summary.completed_on_time ?? 0)]),
    {
      key: "quiz",
      icon: GraduationCap,
      label: ts("quizScore"),
      value: summary.average_quiz_score === null ? "—" : formatScore(summary.average_quiz_score, locale),
      hint: summary.average_quiz_score === null ? ts("quizNone") : ts("quizScoreHint"),
      help: ts("help.quiz"),
    },
  ];

  const empty = rows.length === 0;

  // The numbers behind each chart, for "Show as table" (a screen reader, or anyone who
  // would rather read than hover). Every bucket is listed, including the 0% one.
  const statusTable = {
    columns: [t("table.status"), t("people")],
    rows: CHART_STATUSES.map((st) => [statusLabel(st), number.format(statusRows[st].length)]),
  };
  const spreadTable = {
    columns: [t("table.progress"), t("people")],
    rows: buckets.map((b) => [b.from === b.to ? `${b.from}%` : `${b.from}–${b.to}%`, number.format(b.rows.length)]),
  };
  const storesTable = {
    columns: [t("table.store"), ...CHART_STATUSES.map(statusLabel), t("table.total")],
    rows: storeGroups.map((g) => [
      storeName(g.code),
      ...CHART_STATUSES.map((st) => number.format(g.byStatus[st].length)),
      number.format(g.rows.length),
    ]),
  };
  const storeHeight = Math.max(160, storeGroups.length * 30 + 70);

  return (
    <div className="space-y-3">
      <dl className={cn("grid grid-cols-2 gap-2", kpis.length > 2 && "lg:grid-cols-4")}>
        {kpis.map((k) => {
          const inner = (
            <>
              <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <k.icon className="h-3 w-3" aria-hidden />
                {k.label}
              </dt>
              <dd className={cn("mt-1.5 font-heading text-2xl font-bold leading-none tabular-nums", k.alert && "text-destructive")}>{k.value}</dd>
              {k.hint && <p className="mt-1 truncate text-xs text-muted-foreground">{k.hint}</p>}
            </>
          );
          // The "what does this mean?" icon is a SIBLING of the (maybe clickable) card,
          // never inside it: a button inside a button is not valid.
          return (
            <div key={k.key} className="relative h-full min-w-0">
              {k.onClick ? (
                <button
                  type="button"
                  onClick={k.onClick}
                  className="block h-full w-full min-w-0 rounded-lg border bg-card px-3 py-2.5 text-start outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {inner}
                </button>
              ) : (
                <div className="h-full min-w-0 rounded-lg border bg-card px-3 py-2.5">{inner}</div>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={ts("helpLabel", { name: k.label })}
                    className="absolute end-1.5 top-1.5 rounded-full p-0.5 text-muted-foreground/70 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Info className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="end" className="max-w-64 text-xs leading-relaxed">
                  {k.help}
                </TooltipContent>
              </Tooltip>
            </div>
          );
        })}
      </dl>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <MousePointerClick className="h-3.5 w-3.5" aria-hidden />
        {t("clickHint")}
      </p>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ChartCard title={t("status.title")} hint={t("status.hint")} table={empty ? undefined : statusTable}>
          {empty ? <NoData /> : <ReactApexChart key={`d-${isDark}`} options={donutOptions} series={CHART_STATUSES.map((s) => statusRows[s].length)} type="donut" height={300} />}
        </ChartCard>
        <ChartCard title={t("spread.title")} hint={t("spread.hint")} table={empty ? undefined : spreadTable}>
          {empty ? (
            <NoData />
          ) : (
            <>
              <ReactApexChart
                key={`c-${isDark}-${splitZero}`}
                options={columnOptions}
                series={[{ name: t("people"), data: chartBuckets.map((b) => b.rows.length) }]}
                type="bar"
                height={splitZero && zeroBucket ? 262 : 300}
              />
              {splitZero && zeroBucket && (
                <button
                  type="button"
                  onClick={() => onPick({ title: `${t("spread.title")} · 0%`, people: zeroBucket.rows })}
                  className="mx-1 mb-2 flex w-[calc(100%-0.5rem)] items-center justify-between gap-2 rounded-md border border-dashed px-3 py-1.5 text-start text-xs text-muted-foreground outline-none transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="tabular-nums">{t("spread.notStarted", { count: number.format(zeroBucket.rows.length) })}</span>
                </button>
              )}
            </>
          )}
        </ChartCard>
      </div>

      <ChartCard title={t("stores.title")} hint={t("stores.hint")} table={empty ? undefined : storesTable}>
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

interface ChartTable {
  columns: string[];
  rows: string[][];
}

/**
 * A chart's card. With `table` given it has a "Show as table" toggle that swaps the
 * chart for a plain table of the same numbers; only the one shown is mounted.
 */
function ChartCard({ title, hint, table, children }: { title: string; hint: string; table?: ChartTable; children: React.ReactNode }) {
  const t = useTranslations("courses.reports.charts");
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className="gap-0 py-2">
      <CardHeader className="flex flex-row items-start justify-between gap-2 px-4 pb-1">
        <div className="min-w-0">
          <CardTitle className="font-heading text-sm font-semibold">{title}</CardTitle>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        {table && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-me-2 h-7 shrink-0 gap-1.5 px-2 text-xs text-muted-foreground"
            aria-pressed={asTable}
            onClick={() => setAsTable((v) => !v)}
          >
            {asTable ? <BarChart3 className="h-3.5 w-3.5" aria-hidden /> : <Table2 className="h-3.5 w-3.5" aria-hidden />}
            {asTable ? t("table.hide") : t("table.show")}
          </Button>
        )}
      </CardHeader>
      <CardContent className="px-3 pb-0 [&_.apexcharts-bar-area]:cursor-pointer [&_.apexcharts-pie-area]:cursor-pointer">
        {asTable && table ? <ChartDataTable table={table} /> : children}
      </CardContent>
    </Card>
  );
}

function ChartDataTable({ table }: { table: ChartTable }) {
  return (
    <div className="max-h-80 overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <tr>
            {table.columns.map((c, i) => (
              <th key={c + i} scope="col" className={cn("px-3 py-2", i === 0 ? "text-start" : "text-end")}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r} className="border-t">
              {row.map((cell, i) => (
                <td key={i} className={cn("px-3 py-1.5 tabular-nums", i === 0 ? "text-start font-medium" : "text-end")}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NoData() {
  const t = useTranslations("courses.reports.charts");
  return <p className="py-16 text-center text-sm text-muted-foreground">{t("noData")}</p>;
}
