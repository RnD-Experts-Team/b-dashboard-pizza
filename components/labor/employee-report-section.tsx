"use client";

import { AlertCircle, Star, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { UseEmployeeReportResult } from "@/lib/hooks/use-employee-report";
import { EmployeeReportNotes } from "./employee-report-notes";
import { EmployeeReportRoster } from "./employee-report-roster";
import { EmployeeReportSkeleton } from "./employee-report-skeleton";
import { EmployeeReportSummaryStrip } from "./employee-report-summary";
import { EmployeeReportTrendChart } from "./employee-report-trend";

/** Shown while Data does not send `ratings` yet: a calm note, never an error. */
function RatingsPending() {
  const t = useTranslations("shiftRatings.labor.pending");

  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-1.5 py-8 text-center">
        <Star className="h-5 w-5 text-muted-foreground opacity-60" />
        <p className="text-sm font-medium">{t("title")}</p>
        <p className="max-w-sm text-xs text-muted-foreground">{t("hint")}</p>
      </CardContent>
    </Card>
  );
}

/**
 * The Employee Report block under the labor report: roster counts, the week's
 * shift ratings (average, low ratings, weekly trend, notes) and the roster
 * with each employee's average. Fetched on its own, so a failure here never
 * blocks the labor report above it.
 */
export function EmployeeReportSection({ report }: { report: UseEmployeeReportResult }) {
  const t = useTranslations("shiftRatings.labor.section");
  const { data, error, isLoading, refetch } = report;

  return (
    <>
      {error && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-wrap items-center gap-2 py-3">
            <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
            <p className="flex-1 text-sm text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={refetch}>
              {t("retry")}
            </Button>
          </CardContent>
        </Card>
      )}

      {isLoading && !data && <EmployeeReportSkeleton />}

      {data && data.headcount.total === 0 && data.employees.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Users className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium">{t("emptyTitle")}</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              {t("emptyBody", { store: data.store, from: data.week_start, to: data.week_end })}
            </p>
          </CardContent>
        </Card>
      )}

      {data && (data.headcount.total > 0 || data.employees.length > 0) && (
        <>
          <EmployeeReportSummaryStrip summary={data.summary} headcount={data.headcount} ratings={data.ratings} />
          {data.ratings ? (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <EmployeeReportTrendChart trend={data.ratings.trend} />
              <EmployeeReportNotes notes={data.ratings.notes} />
            </div>
          ) : (
            <RatingsPending />
          )}
          <EmployeeReportRoster employees={data.employees} ratings={data.ratings?.by_employee ?? []} />
        </>
      )}
    </>
  );
}
