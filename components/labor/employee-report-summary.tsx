"use client";

import { AlertTriangle, Star, UserCog, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatRatingAverage } from "@/components/shared/rating-stars";
import type { EmployeeReportHeadcount, EmployeeReportSummary } from "@/types/employee-report.types";
import type { EmployeeReportRatings } from "@/types/ratings.types";
import { SummaryTile } from "./labor-chart";
import { DASH, fmtNumber } from "./labor-format";

/**
 * The strip above the employee report: who is on the roster, the week's
 * average shift rating and how many ratings were low (2 stars or less).
 * `ratings` is missing until Data sends it, so those tiles read "—".
 */
export function EmployeeReportSummaryStrip({
  summary,
  headcount,
  ratings,
}: {
  summary: EmployeeReportSummary;
  headcount: EmployeeReportHeadcount;
  ratings?: EmployeeReportRatings;
}) {
  const t = useTranslations("shiftRatings.labor.summary");
  const hasLow = (ratings?.low_count ?? 0) > 0;

  return (
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
      {/* People currently on staff — same "home" color as the Labor summary strip. */}
      <SummaryTile
        label={t("activeEmployees")}
        value={fmtNumber(summary.active_employees)}
        icon={Users}
        color="text-violet-600 dark:text-violet-400"
        iconBg="bg-violet-500/15 dark:bg-violet-500/20"
        borderColor="border-l-violet-500"
        tooltip={t("activeEmployeesTip")}
      />

      {/* The rest of the roster snapshot — total headcount ever tied to this store. */}
      <SummaryTile
        label={t("totalRoster")}
        value={fmtNumber(headcount.total)}
        caption={t("inactive", { count: headcount.inactive })}
        icon={UserCog}
        color="text-muted-foreground"
        iconBg="bg-muted"
        borderColor="border-l-border"
        tooltip={t("totalRosterTip")}
      />

      {/* The week's average rating — amber, the stars' own colour. */}
      <SummaryTile
        label={t("average")}
        value={formatRatingAverage(ratings?.average)}
        caption={ratings ? t("ratingsCount", { count: ratings.count }) : undefined}
        icon={Star}
        color="text-amber-600 dark:text-amber-400"
        iconBg="bg-amber-500/15 dark:bg-amber-500/20"
        borderColor="border-l-amber-500"
        tooltip={t("averageTip")}
      />

      {/* Low ratings — orange only when there is something to look at. */}
      <SummaryTile
        label={t("lowRatings")}
        value={ratings ? fmtNumber(ratings.low_count) : DASH}
        caption={t("thisWeek")}
        icon={AlertTriangle}
        color={hasLow ? "text-orange-600 dark:text-orange-400" : "text-muted-foreground"}
        iconBg={hasLow ? "bg-orange-500/15 dark:bg-orange-500/20" : "bg-muted"}
        borderColor={hasLow ? "border-l-orange-500" : "border-l-border"}
        isNegative={hasLow}
        tooltip={t("lowRatingsTip")}
      />
    </div>
  );
}
