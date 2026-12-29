"use client";

import { useState } from "react";
import { ArrowLeft, ChevronRight, GraduationCap, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { CoursesEmptyState, CoursesErrorState } from "@/components/courses/shared/courses-states";
import { courseReportsService } from "@/lib/api/services/course-reports.service";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCourseResource } from "@/lib/hooks/use-course-resource";
import { PersonReport } from "./person-report";
import { DueDateText, EnrollmentStatusCell, ProgressCell } from "./report-cells";
import { SelfStartedBadge } from "./self-started-badge";

/**
 * One person's courses in a popup, the same way the course report shows the
 * people behind a chart: a plain list (course, how far, status, due) and a click
 * opens THEIR report for that course right here, with a Back button. No new page.
 * The popup is only as tall as its list; a course report is long, so it gets the room.
 */
export function PersonHistoryDialog({
  userId,
  onClose,
}: {
  /** The person to show; `null` keeps the popup closed. */
  userId: number | null;
  onClose: () => void;
}) {
  const t = useTranslations("courses.reports.history");
  const errorText = useCourseErrorText();
  const [courseId, setCourseId] = useState<number | null>(null);

  const history = useCourseResource(userId === null ? null : String(userId), (signal) =>
    courseReportsService.history(userId as number, signal),
  );
  const user = history.data?.user;
  const courses = history.data?.courses ?? [];

  const close = () => {
    setCourseId(null);
    onClose();
  };

  return (
    <Dialog open={userId !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        className={cn(
          "flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden p-0",
          courseId !== null ? "h-[85vh] sm:max-w-4xl" : "sm:max-w-2xl",
        )}
      >
        <DialogHeader className="shrink-0 border-b px-5 py-3 pe-10 text-start">
          <div className="flex items-center gap-2">
            {courseId !== null && (
              <Button type="button" variant="ghost" size="sm" className="-ms-2 h-8 gap-1.5 px-2" onClick={() => setCourseId(null)}>
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
                {t("backToCourses")}
              </Button>
            )}
            <DialogTitle className="min-w-0 flex-1 truncate font-heading font-semibold" dir="auto">
              {user?.name ?? "…"}
            </DialogTitle>
            {courseId === null && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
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
            )}
          </div>
          <DialogDescription className="text-xs" dir="ltr">
            {user ? `${user.email} · ${t("count", { count: courses.length })}` : " "}
          </DialogDescription>
        </DialogHeader>

        {courseId !== null && userId !== null && (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <PersonReport
              key={courseId}
              courseId={courseId}
              userId={userId}
              embedded
              onChanged={() => void history.refresh()}
              onClose={() => setCourseId(null)}
            />
          </div>
        )}

        <div className={cn("min-h-0 flex-1 overflow-y-auto", courseId !== null && "hidden")}>
          {history.loading && !history.data ? (
            <div className="space-y-2 p-5" aria-hidden>
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : history.error && !history.data ? (
            <div className="p-5">
              <CoursesErrorState error={history.error} onRetry={() => void history.reload()} />
            </div>
          ) : courses.length === 0 ? (
            <div className="p-5">
              <CoursesEmptyState icon={GraduationCap} title={t("empty.title")} body={t("empty.body")} />
            </div>
          ) : (
            <ul className="divide-y">
              {courses.map((row) => (
                <li key={row.enrollment_id}>
                  <button
                    type="button"
                    onClick={() => setCourseId(row.course.id)}
                    className={cn(
                      "group flex w-full items-center gap-3 px-5 py-2.5 text-start outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50",
                      row.status === "cancelled" && "text-muted-foreground",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span dir="auto" className="truncate text-sm font-medium">
                          {row.course.title}
                        </span>
                        <SelfStartedBadge source={row.source} />
                      </span>
                      {row.store_code && <span className="block truncate text-xs text-muted-foreground">{row.store_code}</span>}
                    </span>
                    <span className="hidden w-28 shrink-0 sm:block">
                      <ProgressCell percent={row.progress_percent} label={t("progressLabel", { title: row.course.title })} />
                    </span>
                    <span className="flex w-32 shrink-0 flex-col items-end gap-0.5">
                      <EnrollmentStatusCell status={row.status} isOverdue={row.is_overdue} />
                      {row.due_date && (
                        <span className="text-[11px] text-muted-foreground">
                          {t("columns.due")} <DueDateText value={row.due_date} />
                        </span>
                      )}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground rtl:rotate-180" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
