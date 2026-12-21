"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ApexChart, useChartTheme } from "@/components/business-reports/chart";
import { PagedTable, type PagedColumn } from "@/components/business-reports/paged-table";
import { useReport } from "@/components/business-reports/report-context";
import { ReportBlock, ReportDialog, type ReportStat } from "@/components/business-reports/report-dialog";
import { StoreChecklist, inStores } from "@/components/business-reports/store-checklist";
import { DASH, fmtNumber } from "@/components/labor/labor-format";
import { RatingStars, formatRatingAverage } from "@/components/shared/rating-stars";
import type { BusinessRatings } from "@/types/ratings.types";
import { employeeName } from "./br-people-kit";
import {
  buildLowestRows,
  buildStoreRows,
  ratingTrendOptions,
  ratingTrendSeries,
  trendHasData,
  type LowestRatingRow,
  type StoreRatingRow,
} from "./br-ratings-kit";

const DIALOG_CHART_PX = 300;

function AverageCell({ average }: { average: number | null }) {
  if (average === null) return <>{DASH}</>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <RatingStars value={average} size="sm" />
      <span className="font-semibold tabular-nums">{formatRatingAverage(average)}</span>
    </span>
  );
}

/** Expanded view of the ratings card: the weekly line, every store and the lowest employees. */
export function BrRatingsDialog({ ratings, onClose }: { ratings: BusinessRatings; onClose: () => void }) {
  const t = useTranslations("shiftRatings.business");
  const { storeName } = useReport();
  const theme = useChartTheme();
  const [stores, setStores] = useState<string[]>([]);

  const storeRows = useMemo(() => buildStoreRows(ratings), [ratings]);
  const lowestRows = useMemo(() => buildLowestRows(ratings), [ratings]);
  const visibleLowest = useMemo(() => inStores(lowestRows, stores, (row) => row.store), [lowestRows, stores]);

  const options = useMemo(() => ratingTrendOptions(theme, ratings.trend), [theme, ratings.trend]);
  const series = useMemo(() => ratingTrendSeries(t("seriesName"), ratings.trend), [ratings.trend, t]);

  const storeColumns = useMemo<PagedColumn<StoreRatingRow>[]>(
    () => [
      { key: "store", header: t("store"), render: (r) => <span className="font-medium">{storeName(r.store)}</span>, sortValue: (r) => storeName(r.store) },
      { key: "average", header: t("average"), render: (r) => <AverageCell average={r.average} />, sortValue: (r) => r.average },
      { key: "count", header: t("ratings"), numeric: true, render: (r) => fmtNumber(r.count), sortValue: (r) => r.count },
      { key: "low", header: t("lowRatings"), numeric: true, render: (r) => fmtNumber(r.low_count), sortValue: (r) => r.low_count },
    ],
    [storeName, t],
  );

  const lowestColumns = useMemo<PagedColumn<LowestRatingRow>[]>(
    () => [
      {
        key: "employee",
        header: t("employee"),
        render: (r) => <span className="font-medium">{employeeName(r.name, r.employee_id)}</span>,
        sortValue: (r) => employeeName(r.name, r.employee_id),
      },
      { key: "store", header: t("store"), render: (r) => storeName(r.store), sortValue: (r) => storeName(r.store) },
      { key: "average", header: t("average"), render: (r) => <AverageCell average={r.average} />, sortValue: (r) => r.average },
      { key: "count", header: t("ratings"), numeric: true, render: (r) => fmtNumber(r.count), sortValue: (r) => r.count },
    ],
    [storeName, t],
  );

  const stats: ReportStat[] = [
    { label: t("average"), value: formatRatingAverage(ratings.average), sub: <RatingStars value={ratings.average} size="sm" /> },
    { label: t("ratings"), value: fmtNumber(ratings.count) },
    { label: t("lowRatings"), value: fmtNumber(ratings.low_count), sub: t("lowHint") },
    { label: t("stores"), value: fmtNumber(storeRows.length) },
  ];

  return (
    <ReportDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("title")}
      category="people"
      stats={stats}
      tabs={[
        {
          key: "overview",
          label: t("byWeek"),
          content: (
            <ReportBlock title={t("weeklyTitle")} description={t("weeklyHint")}>
              {trendHasData(ratings.trend) ? (
                <ApexChart key={theme.key} options={options} series={series} type="line" height={DIALOG_CHART_PX} />
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">{t("noWeeks")}</p>
              )}
            </ReportBlock>
          ),
        },
        {
          key: "stores",
          label: t("byStoreTab", { count: storeRows.length }),
          content: (
            <PagedTable
              size="lg"
              rows={storeRows}
              columns={storeColumns}
              rowKey={(r) => r.store}
              initialSort="average"
              initialDir="asc"
              searchText={(r) => storeName(r.store)}
              searchPlaceholder={t("searchStores")}
            />
          ),
        },
        {
          key: "lowest",
          label: t("lowestTab", { count: lowestRows.length }),
          content: (
            <div className="space-y-2">
              <StoreChecklist value={stores} onChange={setStores} />
              <PagedTable
                key={stores.join(",")}
                size="lg"
                rows={visibleLowest}
                columns={lowestColumns}
                rowKey={(r) => `${r.store}-${r.employee_id}`}
                initialSort="average"
                initialDir="asc"
                searchText={(r) => `${employeeName(r.name, r.employee_id)} ${storeName(r.store)}`}
                searchPlaceholder={t("searchEmployees")}
              />
            </div>
          ),
        },
      ]}
    />
  );
}
