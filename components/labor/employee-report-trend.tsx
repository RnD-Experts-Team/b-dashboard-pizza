"use client";

import { useMemo } from "react";
import { TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { V1Empty } from "@/components/dashboard-v1/v1-ui";
import { formatRatingAverage, MAX_STARS } from "@/components/shared/rating-stars";
import { formatDateOnly } from "@/lib/utils/date-display";
import type { ApexOptions } from "apexcharts";
import type { RatingTrendWeek } from "@/types/ratings.types";
import { LaborCard, PEOPLE, ReactApexChart, buildTooltipCustom, useChartBase } from "./labor-chart";

const CHART_HEIGHT = 220;
const LINE_WIDTH = 2.5;
const MARKER_SIZE = 4;
const MARKER_HOVER_SIZE = 6;
const MIN_RATING = 1;
/** One tick per star, 1 to 5. */
const Y_TICKS = MAX_STARS - MIN_RATING;
const LABEL_FONT = "10px";

/**
 * Weekly average shift rating over the trailing weeks (oldest first); a week
 * with no ratings is a gap in the line, never a zero.
 */
export function EmployeeReportTrendChart({ trend }: { trend: RatingTrendWeek[] }) {
  const t = useTranslations("shiftRatings.labor.trend");
  const { base, isDark } = useChartBase();
  const hasData = trend.some((week) => week.average !== null);

  const options: ApexOptions = useMemo(
    () => ({
      ...base,
      chart: { ...base.chart, type: "line" },
      colors: [PEOPLE.chartColors[0]],
      stroke: { curve: "smooth", width: LINE_WIDTH },
      markers: { size: MARKER_SIZE, strokeWidth: 2, hover: { size: MARKER_HOVER_SIZE } },
      xaxis: { ...base.xaxis, categories: trend.map((week) => formatDateOnly(week.week_start, "MMM d")) },
      yaxis: {
        min: MIN_RATING,
        max: MAX_STARS,
        tickAmount: Y_TICKS,
        labels: { style: { fontSize: LABEL_FONT }, formatter: (v: number) => formatRatingAverage(v) },
      },
      tooltip: { custom: buildTooltipCustom({ isDark, formatValue: formatRatingAverage }) },
    }),
    [base, isDark, trend],
  );

  const series = useMemo(
    () => [{ name: t("series"), data: trend.map((week) => week.average) }],
    [trend, t],
  );

  return (
    <LaborCard title={t("title")} icon={TrendingUp}>
      {hasData ? (
        <div className="employee-report-trend-chart h-[220px] overflow-hidden">
          <ReactApexChart options={options} series={series} type="line" height={CHART_HEIGHT} />
        </div>
      ) : (
        <V1Empty icon={TrendingUp}>{t("empty")}</V1Empty>
      )}

      {/* Same fix as labor-trend.tsx — ApexCharts sets its own inline fill on
          these SVG text nodes, so only an `!important` override replaces it. */}
      <style jsx global>{`
        .employee-report-trend-chart .apexcharts-yaxis-label {
          fill: #18181b !important;
        }
        .dark .employee-report-trend-chart .apexcharts-yaxis-label {
          fill: #ffffff !important;
        }
      `}</style>
    </LaborCard>
  );
}
