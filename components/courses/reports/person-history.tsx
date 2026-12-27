"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, GraduationCap, RefreshCw, SearchX } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CoursesEmptyState, CoursesErrorState } from "@/components/courses/shared/courses-states";
import { courseReportsService } from "@/lib/api/services/course-reports.service";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCourseResource } from "@/lib/hooks/use-course-resource";
import type { PersonHistoryCourse } from "@/types/courses.types";
import { DueDateText, EnrollmentStatusCell, OnTimeText, ProgressCell, ScoreText, TimestampText } from "./report-cells";
import { personReportHref } from "./report-cells";
import { SelfStartedBadge } from "./self-started-badge";

/**
 * Every course of one person (`GET course-people/{userId}`), newest first as the
 * server sends it, cancelled ones included (greyed: kept in history). A row
 * opens that person's detail in that course.
 */
export function PersonHistory() {
  const t = useTranslations("courses.reports.history");
  const params = useParams();
  const locale = useLocale();
  const errorText = useCourseErrorText();

  const raw = String(params?.userId ?? "");
  const userId = /^\d+$/.test(raw) ? Number(raw) : null;
  const backHref = `/${locale}/dashboard/courses?tab=people`;

  const history = useCourseResource(userId === null ? null : String(userId), (signal) =>
    courseReportsService.history(userId as number, signal),
  );

  if (userId === null) return <NotAvailable href={backHref} />;
  if (history.loading && !history.data) {
    return (
      <div className="space-y-4" aria-hidden>
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }
  if (history.error && !history.data) {
    return history.error.code === "NOT_FOUND" ? (
      <NotAvailable href={backHref} />
    ) : (
      <div className="space-y-4">
        <BackLink href={backHref} />
        <CoursesErrorState error={history.error} onRetry={() => void history.reload()} />
      </div>
    );
  }
  if (!history.data) return null;

  const { user, courses } = history.data;

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <BackLink href={backHref} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 dir="auto" className="font-heading text-2xl font-bold tracking-tight break-words">
              {user.name}
            </h1>
            <p dir="auto" className="text-sm text-muted-foreground">
              {user.email}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9"
            aria-label={t("refresh")}
            title={t("refresh")}
            disabled={history.loading || history.refreshing}
            onClick={async () => {
              const err = await history.refresh();
              if (err) toast.error(errorText(err));
            }}
          >
            <RefreshCw className={cn("h-4 w-4", history.refreshing && "animate-spin")} />
          </Button>
        </div>
      </div>

      {courses.length === 0 ? (
        <CoursesEmptyState icon={GraduationCap} title={t("empty.title")} body={t("empty.body")} />
      ) : (
        <HistoryList courses={courses} userId={user.id} locale={locale} />
      )}
    </div>
  );
}

function HistoryList({ courses, userId, locale }: { courses: PersonHistoryCourse[]; userId: number; locale: string }) {
  const t = useTranslations("courses.reports.history");
  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start">{t("columns.course")}</th>
                <th className="px-3 py-2 text-start">{t("columns.status")}</th>
                <th className="px-3 py-2 text-start">{t("columns.store")}</th>
                <th className="px-3 py-2 text-start">{t("columns.due")}</th>
                <th className="px-3 py-2 text-start">{t("columns.progress")}</th>
                <th className="px-3 py-2 text-end">{t("columns.quiz")}</th>
                <th className="px-3 py-2 text-start">{t("columns.completed")}</th>
              </tr>
            </thead>
            <tbody>
              {courses.map((row) => {
                const href = personReportHref(locale, row.course.id, userId);
                const cancelled = row.status === "cancelled";
                return (
                  <tr
                    key={row.enrollment_id}
                    className={cn("group border-t transition-colors hover:bg-muted/40", cancelled && "text-muted-foreground")}
                  >
                    <td className="max-w-0 min-w-48 px-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <Link href={href} className="truncate font-medium outline-none group-hover:underline focus-visible:underline">
                          <span dir="auto">{row.course.title}</span>
                        </Link>
                        <SelfStartedBadge source={row.source} />
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <EnrollmentStatusCell status={row.status} isOverdue={row.is_overdue} />
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap tabular-nums">{row.store_code ?? "—"}</td>
                    <td className="px-3 py-2.5 text-xs">
                      <DueDateText value={row.due_date} />
                    </td>
                    <td className="px-3 py-2.5">
                      <ProgressCell percent={row.progress_percent} label={t("progressLabel", { title: row.course.title })} />
                    </td>
                    <td className="px-3 py-2.5 text-end">
                      <ScoreText score={row.quiz_score} />
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      {row.completed_at ? (
                        <div className="flex flex-col">
                          <TimestampText value={row.completed_at} />
                          <OnTimeText completedOnTime={row.completed_on_time} />
                        </div>
                      ) : cancelled && row.cancelled_at ? (
                        <span className="text-muted-foreground">
                          {t("unassignedOn")} <TimestampText value={row.cancelled_at} />
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ul className="space-y-2 md:hidden">
        {courses.map((row) => (
          <li key={row.enrollment_id}>
            <Link
              href={personReportHref(locale, row.course.id, userId)}
              className={cn(
                "block space-y-2 rounded-lg border bg-card p-3 shadow-sm transition-colors hover:bg-muted/40",
                row.status === "cancelled" && "text-muted-foreground",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p dir="auto" className="min-w-0 flex-1 text-sm font-medium break-words">
                  {row.course.title}
                </p>
                <EnrollmentStatusCell status={row.status} isOverdue={row.is_overdue} />
              </div>
              <SelfStartedBadge source={row.source} />
              <ProgressCell percent={row.progress_percent} label={t("progressLabel", { title: row.course.title })} />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                {row.due_date ? (
                  <span>
                    {t("columns.due")}: <DueDateText value={row.due_date} />
                  </span>
                ) : (
                  <span />
                )}
                <ScoreText score={row.quiz_score} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function BackLink({ href }: { href: string }) {
  const t = useTranslations("courses.reports.history");
  return (
    <Button variant="ghost" size="sm" asChild className="-ms-2 gap-1.5">
      <Link href={href}>
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
        {t("back")}
      </Link>
    </Button>
  );
}

function NotAvailable({ href }: { href: string }) {
  const t = useTranslations("courses.reports.history.notAvailable");
  return (
    <CoursesEmptyState
      icon={SearchX}
      title={t("title")}
      body={t("body")}
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={href}>{t("action")}</Link>
        </Button>
      }
    />
  );
}
