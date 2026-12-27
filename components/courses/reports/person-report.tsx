"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CalendarClock, History, RefreshCw, SearchX, UserMinus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/toolbox-tickets/admin/confirm-dialog";
import { CoursesEmptyState, CoursesErrorState } from "@/components/courses/shared/courses-states";
import { coursesService } from "@/lib/api/services/courses.service";
import { courseReportsService } from "@/lib/api/services/course-reports.service";
import { parseCourseError } from "@/lib/courses/errors";
import { useCourseBreadcrumb } from "@/lib/hooks/use-course-breadcrumb";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCourseResource } from "@/lib/hooks/use-course-resource";
import { useCoursesAccess } from "@/lib/hooks/use-courses-access";
import { useQuizText } from "@/lib/hooks/use-quiz-text";
import type { PersonLessonReport } from "@/types/courses.types";
import { DueDateDialog } from "./due-date-dialog";
import { SelfStartedBadge } from "./self-started-badge";
import { PersonLessons } from "./person-lessons";
import { PersonOverview } from "./person-overview";

/**
 * One person in one course: who they are, where they stand, every lesson they
 * worked on — and, for someone who may manage enrollments, the three things
 * HQ can do: move the due date, give one more quiz attempt, unassign.
 * Reading needs `view course reports`; the buttons need `manage courses` too.
 *
 * It is a page (ids from the URL) and ALSO the body of the people popup on the course
 * report (`embedded`, ids as props): no back link, a smaller name, and `onChanged`
 * tells the report behind it to re-read after a due date / unassign; `onClose` leaves
 * the person's view when the enrollment was deleted.
 */
export function PersonReport({
  courseId: courseIdProp,
  userId: userIdProp,
  embedded = false,
  onChanged,
  onClose,
}: {
  courseId?: number;
  userId?: number;
  embedded?: boolean;
  onChanged?: () => void;
  onClose?: () => void;
} = {}) {
  const t = useTranslations("courses.reports.person");
  const params = useParams();
  const router = useRouter();
  const locale = useLocale();
  const errorText = useCourseErrorText();
  const access = useCoursesAccess();

  const rawCourse = String(params?.courseId ?? "");
  const rawUser = String(params?.userId ?? "");
  const courseId = courseIdProp ?? (/^\d+$/.test(rawCourse) ? Number(rawCourse) : null);
  const userId = userIdProp ?? (/^\d+$/.test(rawUser) ? Number(rawUser) : null);
  const reportHref = `/${locale}/dashboard/courses/reports/${courseId ?? ""}`;
  const listHref = `/${locale}/dashboard/courses?tab=reports`;

  const report = useCourseResource(
    courseId === null || userId === null ? null : `${courseId}:${userId}`,
    (signal) => courseReportsService.person(courseId as number, userId as number, signal),
  );
  useCourseBreadcrumb(courseId, report.data?.course.title);
  const quizText = useQuizText(courseId, access.canManage);

  const [dueOpen, setDueOpen] = useState(false);
  const [unassignOpen, setUnassignOpen] = useState(false);
  const [grant, setGrant] = useState<PersonLessonReport | null>(null);

  const data = report.data;
  const enrollment = data?.enrollment ?? null;
  const active = enrollment !== null && enrollment.status !== "cancelled";
  const canAct = access.canManageEnrollments && active;

  const saveDueDate = useCallback(
    async (dueDate: string) => {
      if (!enrollment) return;
      try {
        await coursesService.updateEnrollment(enrollment.enrollment_id, { due_date: dueDate });
        toast.success(t("actions.dueSaved"));
        await report.refresh();
        onChanged?.();
      } catch (e) {
        toast.error(errorText(parseCourseError(e)));
        throw e;
      }
    },
    [enrollment, errorText, report, t, onChanged],
  );

  const grantAttempt = useCallback(async () => {
    if (!enrollment || !grant) return;
    try {
      await coursesService.updateEnrollment(enrollment.enrollment_id, { extra_attempt_lesson_id: grant.id });
      toast.success(t("actions.attemptGiven", { title: grant.title }));
      await report.refresh();
      onChanged?.();
    } catch (e) {
      toast.error(errorText(parseCourseError(e)));
      throw e;
    }
  }, [enrollment, grant, errorText, report, t, onChanged]);

  const unassign = useCallback(async () => {
    if (!enrollment) return;
    try {
      const result = await coursesService.deleteEnrollment(enrollment.enrollment_id);
      if (result.result === "deleted") {
        // Never started: nothing is kept, so there is no report left to read.
        toast.success(t("actions.unassignedDeleted"));
        onChanged?.();
        if (embedded) onClose?.();
        else router.replace(reportHref);
      } else {
        toast.success(t("actions.unassignedCancelled"));
        await report.refresh();
        onChanged?.();
      }
    } catch (e) {
      toast.error(errorText(parseCourseError(e)));
      throw e;
    }
  }, [enrollment, errorText, report, reportHref, router, t, embedded, onChanged, onClose]);

  const historyHref = `/${locale}/dashboard/courses/people/${userId}`;

  if (courseId === null || userId === null) return <NotAvailable href={listHref} />;
  if (report.loading && !data) return <PersonSkeleton />;
  if (report.error && !data) {
    return report.error.code === "NOT_FOUND" ? (
      <NotAvailable href={reportHref} />
    ) : (
      <div className="space-y-4">
        {!embedded && <BackLink href={reportHref} />}
        <CoursesErrorState error={report.error} onRetry={() => void report.reload()} />
      </div>
    );
  }
  if (!data || !enrollment) return null;

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        {!embedded && <BackLink href={reportHref} label={t("backTo", { title: data.course.title })} />}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 dir="auto" className={cn("font-heading font-bold tracking-tight break-words", embedded ? "text-xl" : "text-2xl")}>
                {enrollment.user.name}
              </h1>
              <SelfStartedBadge source={enrollment.source} />
            </div>
            <p className="text-sm text-muted-foreground">
              <span dir="auto">{enrollment.user.email}</span>
              {enrollment.store_code && <> · {t("store", { code: enrollment.store_code })}</>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label={t("refresh")}
              title={t("refresh")}
              disabled={report.loading || report.refreshing}
              onClick={async () => {
                const err = await report.refresh();
                if (err) toast.error(errorText(err));
              }}
            >
              <RefreshCw className={cn("h-4 w-4", report.refreshing && "animate-spin")} />
            </Button>
            {access.canSearchPeople && !embedded && (
              <Button variant="outline" size="sm" asChild>
                <Link href={historyHref}>
                  <History className="me-1.5 h-4 w-4" aria-hidden />
                  {t("allCourses")}
                </Link>
              </Button>
            )}
            {access.canManageEnrollments && active && (
              <>
                {/* A self-started course has no due date to move (the server answers 422). */}
                {enrollment.due_date && (
                  <Button variant="outline" size="sm" onClick={() => setDueOpen(true)}>
                    <CalendarClock className="me-1.5 h-4 w-4" aria-hidden />
                    {t("actions.moveDue")}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setUnassignOpen(true)}
                >
                  <UserMinus className="me-1.5 h-4 w-4" aria-hidden />
                  {t("actions.unassign")}
                </Button>
              </>
            )}
          </div>
        </div>
        {access.canManageEnrollments && active && (
          <p className="text-xs text-muted-foreground">{t("actions.attemptHint")}</p>
        )}
        {access.canManageEnrollments && !active && (
          <p className="text-xs text-muted-foreground">
            {t("actions.cancelledNote")}{" "}
            {access.canManage && (
              <Link
                href={`/${locale}/dashboard/courses/manage/${courseId}/assignments`}
                className="font-medium text-foreground underline-offset-2 hover:underline"
              >
                {t("actions.assignAgain")}
              </Link>
            )}
          </p>
        )}
      </div>

      <PersonOverview data={data} />

      <PersonLessons
        lessons={data.lessons}
        quizText={quizText}
        canGrantAttempt={canAct}
        onGrantAttempt={setGrant}
      />

      {enrollment.due_date && (
        <DueDateDialog
          open={dueOpen}
          onOpenChange={setDueOpen}
          name={enrollment.user.name}
          current={enrollment.due_date}
          onSave={saveDueDate}
        />
      )}

      <ConfirmDialog
        open={grant !== null}
        onOpenChange={(open) => !open && setGrant(null)}
        title={t("actions.attemptTitle")}
        description={t("actions.attemptDescription", { name: enrollment.user.name, title: grant?.title ?? "" })}
        confirmLabel={t("actions.attemptConfirm")}
        onConfirm={grantAttempt}
      />

      <ConfirmDialog
        open={unassignOpen}
        onOpenChange={setUnassignOpen}
        title={t("actions.unassignTitle")}
        description={t(enrollment.source === "self" ? "actions.unassignSelfDescription" : "actions.unassignDescription", {
          name: enrollment.user.name,
        })}
        confirmLabel={t("actions.unassignConfirm")}
        destructive
        onConfirm={unassign}
      />
    </div>
  );
}

function BackLink({ href, label }: { href: string; label?: string }) {
  const t = useTranslations("courses.reports");
  return (
    <Button variant="ghost" size="sm" asChild className="-ms-2 gap-1.5">
      <Link href={href}>
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
        <span dir="auto">{label ?? t("backToReport")}</span>
      </Link>
    </Button>
  );
}

function NotAvailable({ href }: { href: string }) {
  const t = useTranslations("courses.reports.person.notAvailable");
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

function PersonSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-9 w-72 max-w-full" />
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-32 w-full rounded-xl" />
    </div>
  );
}
