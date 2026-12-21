"use client";

import { useMemo, useState } from "react";
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { V1Card } from "@/components/dashboard-v1/v1-card";
import { V1DataRow, V1Empty, V1Metric, V1MetricGrid, V1SubLabel } from "@/components/dashboard-v1/v1-ui";
import { ApexChart, useChartTheme } from "@/components/business-reports/chart";
import { PagedTable, type PagedColumn } from "@/components/business-reports/paged-table";
import { useReport } from "@/components/business-reports/report-context";
import { DASH, fmtNumber } from "@/components/labor/labor-format";
import { RatingStars, formatRatingAverage } from "@/components/shared/rating-stars";
import type { DebriefsSection } from "@/types/business-reports.types";
import type { RatingTrendWeek } from "@/types/ratings.types";
import { PREVIEW_ROWS, ROW_CARD_HEIGHT, employeeName } from "./br-people-kit";
import { BrRatingsDialog } from "./br-ratings-dialog";
import {
  buildLowestRows,
  buildStoreRows,
  ratingTrendOptions,
  ratingTrendSeries,
  trendHasData,
  type StoreRatingRow,
} from "./br-ratings-kit";

/* ──────────────────────────────────────────────────────────────────────────
 *  Shift ratings — the Data service's shift ratings (1 to 5 stars) over the
 *  range for every loaded store: the average and count, low ratings, the
 *  average per store, the lowest employees and the weekly line. It reads the
 *  `ratings` of the "debriefs" section; until Data sends it the card shows a
 *  calm "will show here" note instead of an error.
 * ────────────────────────────────────────────────────────────────────────── */

const CHART_PX = 120;
const LOWEST_PREVIEW = 5;
/** A stable empty list, so the chart memos below do not rerun on every render. */
const NO_WEEKS: RatingTrendWeek[] = [];

/** A value with its stars, "—" without a rating. */
function Average({ value }: { value: number | null }) {
  if (value === null) return <>{DASH}</>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <RatingStars value={value} size="sm" />
      <span className="font-semibold tabular-nums">{formatRatingAverage(value)}</span>
    </span>
  );
}

export function BrRatings({ data }: { data: DebriefsSection }) {
  const t = useTranslations("shiftRatings.business");
  const { storeName } = useReport();
  const theme = useChartTheme();
  const [open, setOpen] = useState(false);
  const ratings = data.ratings;

  const storeRows = useMemo(() => (ratings ? buildStoreRows(ratings) : []), [ratings]);
  const lowest = useMemo(() => (ratings ? buildLowestRows(ratings).slice(0, LOWEST_PREVIEW) : []), [ratings]);
  const trend = ratings?.trend ?? NO_WEEKS;
  const options = useMemo(() => ratingTrendOptions(theme, trend), [theme, trend]);
  const series = useMemo(() => ratingTrendSeries(t("seriesName"), trend), [trend, t]);

  const columns = useMemo<PagedColumn<StoreRatingRow>[]>(
    () => [
      { key: "store", header: t("store"), render: (r) => <span className="font-medium">{storeName(r.store)}</span>, sortValue: (r) => storeName(r.store) },
      { key: "average", header: t("average"), render: (r) => <Average value={r.average} />, sortValue: (r) => r.average },
      { key: "count", header: t("ratings"), numeric: true, render: (r) => fmtNumber(r.count), sortValue: (r) => r.count },
      { key: "low", header: t("lowRatings"), numeric: true, render: (r) => fmtNumber(r.low_count), sortValue: (r) => r.low_count },
    ],
    [storeName, t],
  );

  const hasAny = ratings !== undefined && ratings.count > 0;
  const emptyNote = ratings === undefined ? t("pending") : t("none");

  return (
    <V1Card
      reportId="br-ratings"
      title={t("title")}
      category="people"
      period="R"
      span={4}
      height={ROW_CARD_HEIGHT}
      onExpand={hasAny ? () => setOpen(true) : undefined}
    >
      {ratings && hasAny ? (
        <div className="space-y-1.5">
          <V1MetricGrid cols={3}>
            <V1Metric label={t("average")} value={formatRatingAverage(ratings.average)} sub={<RatingStars value={ratings.average} size="sm" />} />
            <V1Metric label={t("ratings")} value={fmtNumber(ratings.count)} />
            <V1Metric
              label={t("lowRatings")}
              value={fmtNumber(ratings.low_count)}
              sub={t("lowHint")}
              accent={ratings.low_count > 0 ? "text-orange-600 dark:text-orange-400" : undefined}
            />
          </V1MetricGrid>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="min-w-0">
              <V1SubLabel className="mb-1">{t("byStore")}</V1SubLabel>
              <PagedTable
                rows={storeRows}
                columns={columns}
                rowKey={(r) => r.store}
                initialSort="average"
                initialDir="asc"
                pageSize={PREVIEW_ROWS}
              />
            </div>
            <div className="min-w-0 space-y-2">
              {trendHasData(trend) && (
                <div>
                  <V1SubLabel>{t("weekly")}</V1SubLabel>
                  <ApexChart key={theme.key} options={options} series={series} type="line" height={CHART_PX} />
                </div>
              )}
              {lowest.length > 0 && (
                <div>
                  <V1SubLabel className="mb-0.5">{t("lowest")}</V1SubLabel>
                  {lowest.map((row) => (
                    <V1DataRow
                      key={`${row.store}-${row.employee_id}`}
                      label={`${employeeName(row.name, row.employee_id)} · ${storeName(row.store)}`}
                      value={<Average value={row.average} />}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <V1Empty icon={Star}>{emptyNote}</V1Empty>
      )}

      {open && ratings && <BrRatingsDialog ratings={ratings} onClose={() => setOpen(false)} />}
    </V1Card>
  );
}
