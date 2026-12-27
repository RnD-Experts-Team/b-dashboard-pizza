"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, ChevronRight, PartyPopper, SearchX } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CourseCover } from "@/components/courses/shared/course-cover";
import { CoursesEmptyState, CoursesErrorState, useLoadingLabel } from "@/components/courses/shared/courses-states";
import { CourseTypeBadge } from "@/components/courses/shared/course-type-badge";
import { ProgressBar } from "@/components/courses/shared/progress-bar";
import { clampPercent, formatDuration } from "@/lib/courses/format";
import { useCourseBreadcrumb } from "@/lib/hooks/use-course-breadcrumb";
import { useLearnerCourse } from "@/lib/hooks/use-learner-course";
import type { LearnerCourse as LearnerCourseData, LearnerLesson } from "@/types/courses.types";
import { DueChip } from "./due-chip";
import { JoinCourse } from "./join-course";
import { ENROLLMENT_VISUALS, isEnrollmentStatus } from "./enrollment-status";
import { LessonStateIcon, LessonTypeIcon, lessonHref } from "./lesson-state-icon";

/**
 * The learner's course page — and the target of the notification link. Lessons
 * in order, each done / open / locked as the SERVER says: this screen never works
 * out what is locked. A locked lesson is not a link and says what to finish first.
 */
export function LearnerCourse() {
  const params = useParams();
  const locale = useLocale();
  const raw = String(params?.courseId ?? "");
  const courseId = /^\d+$/.test(raw) ? Number(raw) : null;
  const { course, loading, error, reload } = useLearnerCourse(courseId);
  useCourseBreadcrumb(courseId, course?.course.title);
  const backHref = `/${locale}/dashboard/courses`;

  if (courseId === null) return <NotAvailable backHref={backHref} />;
  if (loading && !course) return <CourseSkeleton />;
  if (error && !course) {
    // No enrollment answers 404 too: a public course can still be started from here.
    return error.code === "NOT_FOUND" ? (
      <JoinCourse
        courseId={courseId}
        onStarted={() => void reload()}
        back={<BackLink href={backHref} />}
        unavailable={<NotAvailable backHref={backHref} />}
      />
    ) : (
      <div className="space-y-4">
        <BackLink href={backHref} />
        <CoursesErrorState error={error} onRetry={reload} />
      </div>
    );
  }
  if (!course) return null;

  return (
    <div className="space-y-5">
      <BackLink href={backHref} />
      <CourseHeader data={course} courseId={courseId} locale={locale} />
      <LessonList data={course} courseId={courseId} locale={locale} />
    </div>
  );
}

function BackLink({ href }: { href: string }) {
  const t = useTranslations("courses.course");
  return (
    <Button variant="ghost" size="sm" asChild className="-ms-2 gap-1.5">
      <Link href={href}>
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
        {t("back")}
      </Link>
    </Button>
  );
}

function NotAvailable({ backHref }: { backHref: string }) {
  const t = useTranslations("courses.course");
  return (
    <div className="space-y-4">
      <BackLink href={backHref} />
      <CoursesEmptyState
        icon={SearchX}
        title={t("notAvailable.title")}
        body={t("notAvailable.body")}
        action={
          <Button variant="outline" size="sm" asChild>
            <Link href={backHref}>{t("notAvailable.action")}</Link>
          </Button>
        }
      />
    </div>
  );
}

/** The lesson the "Start / Continue" button opens: the first one that is open and not done. */
export function nextLessonOf(data: LearnerCourseData): LearnerLesson | null {
  const lessons = [...data.lessons].sort((a, b) => a.position - b.position);
  return lessons.find((l) => l.state === "open") ?? lessons[0] ?? null;
}

function CourseHeader({
  data,
  courseId,
  locale,
}: {
  data: LearnerCourseData;
  courseId: number;
  locale: string;
}) {
  const t = useTranslations("courses.course");
  const tStatus = useTranslations("courses.enrollment");
  const { course, enrollment } = data;
  const target = nextLessonOf(data);
  const completed = enrollment.status === "completed";
  const pct =
    enrollment.required_total > 0
      ? clampPercent((enrollment.required_done / enrollment.required_total) * 100)
      : clampPercent(enrollment.progress_percent);
  const visual = isEnrollmentStatus(enrollment.status) ? ENROLLMENT_VISUALS[enrollment.status] : null;
  const StatusIcon = visual?.icon;
  const seconds = data.lessons.reduce((sum, l) => sum + (l.video?.duration_seconds ?? 0), 0);
  const length = formatDuration(seconds);

  const action = completed
    ? t("actions.review")
    : enrollment.status === "in_progress"
      ? t("actions.continue")
      : t("actions.start");

  // `@container` sits on the section; the layout switches on its children, never on itself.
  return (
    <section className="@container overflow-hidden rounded-xl border bg-card text-card-foreground">
      <div className="flex flex-col gap-4 p-4 @xl:flex-row @xl:gap-5 @xl:p-5">
        <CourseCover url={course.cover_url} size="lg" className="@xl:w-44 @xl:shrink-0 @xl:self-start" />

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 dir="auto" className="font-heading text-xl font-bold tracking-tight @xl:text-2xl">
                {course.title}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium">
                {StatusIcon && <StatusIcon className={cn("h-3.5 w-3.5", visual?.className)} aria-hidden />}
                {isEnrollmentStatus(enrollment.status) ? tStatus(enrollment.status) : enrollment.status}
              </span>
              <CourseTypeBadge type={course.course_type} />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <DueChip enrollment={enrollment} />
              <span className="text-xs text-muted-foreground">
                {t("facts.lessons", { count: data.lessons.length })}
                {length ? ` · ${t("facts.video", { duration: length })}` : ""}
              </span>
            </div>
            {course.description && (
              <p dir="auto" className="line-clamp-3 max-w-prose whitespace-pre-line text-sm text-muted-foreground">
                {course.description}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3 @xl:flex-row @xl:items-end @xl:gap-5">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>{t("progress", { done: enrollment.required_done, total: enrollment.required_total })}</span>
                <span className="font-medium tabular-nums text-foreground">{pct}%</span>
              </div>
              <ProgressBar value={pct} label={t("progressLabel")} />
            </div>
            {target && (
              <Button asChild className="shrink-0 @xl:min-w-36">
                <Link href={lessonHref(locale, courseId, target.id)}>
                  {action}
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {data.free_mode && (
        <div className="flex items-center gap-3 border-t bg-muted/40 px-4 py-2.5 text-sm @xl:px-5">
          <PartyPopper className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <p className="min-w-0">
            <span className="font-medium">{t("freeMode.title")}</span>
            <span className="text-muted-foreground"> · {t("freeMode.body")}</span>
          </p>
        </div>
      )}
    </section>
  );
}

function LessonList({
  data,
  courseId,
  locale,
}: {
  data: LearnerCourseData;
  courseId: number;
  locale: string;
}) {
  const t = useTranslations("courses.course");
  const lessons = [...data.lessons].sort((a, b) => a.position - b.position);
  const titleOf = new Map(lessons.map((l) => [l.id, l.title]));
  const done = lessons.filter((l) => l.state === "done").length;
  // Mark where to go next, but not on a finished course (every lesson is open then).
  const nextId = data.enrollment.status === "completed" ? null : (nextLessonOf(data)?.id ?? null);

  return (
    <section className="space-y-3" aria-label={t("lessons.title")}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-heading text-base font-semibold">{t("lessons.title")}</h2>
        <span className="text-xs tabular-nums text-muted-foreground">
          {t("lessons.doneCount", { done, total: lessons.length })}
        </span>
      </div>
      <ol className="divide-y overflow-hidden rounded-xl border bg-card">
        {lessons.map((lesson, i) => (
          <LessonRow
            key={lesson.id}
            lesson={lesson}
            index={i + 1}
            isNext={lesson.id === nextId}
            href={lessonHref(locale, courseId, lesson.id)}
            blockingTitle={lesson.blocking_lesson_id ? titleOf.get(lesson.blocking_lesson_id) : undefined}
          />
        ))}
      </ol>
    </section>
  );
}

function LessonRow({
  lesson,
  index,
  isNext,
  href,
  blockingTitle,
}: {
  lesson: LearnerLesson;
  index: number;
  isNext: boolean;
  href: string;
  blockingTitle?: string;
}) {
  const t = useTranslations("courses.course");
  const locked = lesson.state === "locked";

  const meta: string[] = [lesson.type === "quiz" ? t("lessons.quiz") : t("lessons.video")];
  if (lesson.video) {
    const d = formatDuration(lesson.video.duration_seconds);
    if (d) meta.push(d);
    if (lesson.state !== "done" && lesson.video.percent > 0) {
      meta.push(t("lessons.watched", { percent: clampPercent(lesson.video.percent) }));
    }
  }
  if (lesson.quiz) {
    meta.push(t("lessons.questions", { count: lesson.quiz.questions.length }));
    if (lesson.quiz.best_score !== null) {
      meta.push(t("lessons.bestScore", { score: Math.round(lesson.quiz.best_score) }));
    }
  }
  meta.push(lesson.is_required ? t("lessons.required") : t("lessons.optional"));

  const body = (
    <>
      <LessonStateIcon state={lesson.state} className="shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p dir="auto" className={cn("truncate text-sm font-medium", locked && "text-muted-foreground")}>
          <span className="me-2 tabular-nums text-muted-foreground">{index}.</span>
          {lesson.title}
        </p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <LessonTypeIcon type={lesson.type} />
          {meta.join(" · ")}
        </p>
        {locked && (
          <p className="text-xs text-muted-foreground">
            {blockingTitle ? t("lessons.finishFirst", { title: blockingTitle }) : t("lessons.locked")}
          </p>
        )}
      </div>
      {isNext && (
        <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">
          {t("lessons.upNext")}
        </span>
      )}
      {!isNext && !locked && (
        <span className="shrink-0 text-xs text-muted-foreground">
          {lesson.state === "done" ? t("lessons.done") : t("lessons.open")}
        </span>
      )}
      {!locked && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />}
    </>
  );

  return (
    <li>
      {locked ? (
        <div className="flex items-center gap-3 px-4 py-3.5" aria-disabled="true">
          {body}
        </div>
      ) : (
        <Link
          href={href}
          className={cn(
            "flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none",
            isNext && "bg-muted/40",
          )}
        >
          {body}
        </Link>
      )}
    </li>
  );
}

function CourseSkeleton() {
  const loadingLabel = useLoadingLabel();
  return (
    <div className="space-y-4" role="status" aria-busy="true" aria-label={loadingLabel}>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-48 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
