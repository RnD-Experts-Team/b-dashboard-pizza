import type { ApexOptions } from "apexcharts";
import { MAX_STARS, formatRatingAverage } from "@/components/shared/rating-stars";
import type { useChartTheme } from "@/components/business-reports/chart";
import type { BusinessRatings, LowestRatedEmployee, RatingTrendWeek, StoreRatings } from "@/types/ratings.types";
import { peopleLineOptions } from "./br-people-kit";
import { weekLabel } from "../../report-format";

/* ──────────────────────────────────────────────────────────────────────────
 *  Pure helpers for the Business Reports shift-ratings card: the per-store
 *  rows, the lowest employees across stores and the weekly line. A `null`
 *  average means "no rating yet" and is never turned into 0.
 * ────────────────────────────────────────────────────────────────────────── */

const MIN_RATING = 1;
/** One tick per star, 1 to 5. */
const Y_TICKS = MAX_STARS - MIN_RATING;
const LABEL_FONT = "10px";

export interface StoreRatingRow extends StoreRatings {
  store: string;
}

export interface LowestRatingRow extends LowestRatedEmployee {
  store: string;
}

/** One row per store the report was asked for. */
export function buildStoreRows(ratings: BusinessRatings): StoreRatingRow[] {
  return Object.entries(ratings.by_store).map(([store, block]) => ({ store, ...block }));
}

/** The lowest employees of every store (up to 5 each), the weakest average first. */
export function buildLowestRows(ratings: BusinessRatings): LowestRatingRow[] {
  return Object.entries(ratings.by_store)
    .flatMap(([store, block]) => block.lowest.map((employee) => ({ store, ...employee })))
    .sort((a, b) => (a.average ?? Number.POSITIVE_INFINITY) - (b.average ?? Number.POSITIVE_INFINITY));
}

/** True when at least one week of the trend has a rating. */
export function trendHasData(trend: RatingTrendWeek[]): boolean {
  return trend.some((week) => week.average !== null);
}

type ChartTheme = ReturnType<typeof useChartTheme>;

/** The weekly average line: 1 to 5 on the y axis, a gap for a week with no ratings. */
export function ratingTrendOptions(theme: ChartTheme, trend: RatingTrendWeek[]): ApexOptions {
  const base = peopleLineOptions(theme, trend.map((week) => weekLabel(week)), formatRatingAverage);
  return {
    ...base,
    yaxis: {
      min: MIN_RATING,
      max: MAX_STARS,
      tickAmount: Y_TICKS,
      labels: { style: { colors: theme.label, fontSize: LABEL_FONT }, formatter: formatRatingAverage },
    },
  };
}

/** The chart's series: one point per week, `null` for a week with no ratings. */
export function ratingTrendSeries(name: string, trend: RatingTrendWeek[]) {
  return [{ name, data: trend.map((week) => week.average) }];
}
