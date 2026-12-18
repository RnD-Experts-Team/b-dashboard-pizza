"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { CourseCover } from "@/components/courses/shared/course-cover";
import { CourseTypeBadge } from "@/components/courses/shared/course-type-badge";
import { ProgressBar } from "@/components/courses/shared/progress-bar";
import { clampPercent, formatScore } from "@/lib/courses/format";
import type { LearnerCourseItem } from "@/types/courses.types";
import { DueChip } from "./due-chip";

export function learnerCourseHref(locale: string, courseId: number): string {
  return `/${locale}/dashboard/courses/${courseId}`;
}

function percentOf(item: LearnerCourseItem): number {
  const { enrollment } = item;
  return enrollment.required_total > 0
    ? clampPercent((enrollment.required_done / enrollment.required_total) * 100)
    : clampPercent(enrollment.progress_percent);
}

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/**
 * One course still to do, one row of the To do list: no picture, just what it is,
 * when it is due, how far along, and ONE button that says what happens (Start or
 * Continue). The whole row is the link. The server already sorts overdue first, so
 * the first row is what to do next.
 *
 * A SMALL cover sits at the start of the row (user-requested 2026-12-14: no big
 * images, but a thumbnail is welcome). Every row's button looks the same: a filled
 * one on the first row only read as inconsistent. Low on colour: only an overdue
 * course is red (its due text); everything else is neutral.
 */
const THUMB = "h-12 w-[5.25rem] sm:h-14 sm:w-24";

export function CourseRow({ item }: { item: LearnerCourseItem }) {
  const t = useTranslations("courses.learn");
  const locale = useLocale();
  const { course, enrollment } = item;
  const pct = percentOf(item);
  const started = enrollment.status === "in_progress" || enrollment.required_done > 0;

  return (
    <Link
      href={learnerCourseHref(locale, course.id)}
      className={cn("group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40", FOCUS)}
    >
      <CourseCover url={course.cover_url} size="sm" className={THUMB} />

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex min-w-0 items-center gap-2">
            <h3 dir="auto" className="font-heading min-w-0 truncate text-sm font-semibold leading-snug">
              {course.title}
            </h3>
            <CourseTypeBadge type={course.course_type} />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <DueChip enrollment={enrollment} />
            <span className="text-xs tabular-nums text-muted-foreground">
              {t("card.progress", { done: enrollment.required_done, total: enrollment.required_total })}
            </span>
          </div>
        </div>
        <div className="flex max-w-sm items-center gap-2">
          <ProgressBar value={pct} label={t("card.progressLabel", { title: course.title })} className="h-1.5" />
          <span className="w-9 shrink-0 text-start text-[11px] font-medium tabular-nums text-muted-foreground">
            {pct}%
          </span>
        </div>
      </div>

      <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border px-3 text-xs font-medium transition-colors group-hover:bg-muted">
        {started ? t("action.continue") : t("action.start")}
        <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
      </span>
    </Link>
  );
}

/** A finished course, one row of the Completed list: title, when, how it went, Review. */
export function CompletedRow({ item }: { item: LearnerCourseItem }) {
  const t = useTranslations("courses.learn");
  const locale = useLocale();
  const { course, enrollment } = item;
  const score = formatScore(enrollment.quiz_score, locale);

  return (
    <Link
      href={learnerCourseHref(locale, course.id)}
      className={cn("group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40", FOCUS)}
    >
      <CourseCover url={course.cover_url} size="sm" className={THUMB} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <h3 dir="auto" className="font-heading min-w-0 truncate text-sm font-semibold">
            {course.title}
          </h3>
          <CourseTypeBadge type={course.course_type} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <DueChip enrollment={enrollment} />
          <span className="text-xs tabular-nums text-muted-foreground">
            {t("card.lessonsDone", { total: enrollment.required_total })}
          </span>
        </div>
      </div>
      {score && (
        <span className="hidden shrink-0 text-end sm:block">
          <span className="font-heading block text-sm font-bold tabular-nums leading-none">{score}</span>
          <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("card.quiz")}
          </span>
        </span>
      )}
      <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border px-3 text-xs font-medium transition-colors group-hover:bg-muted">
        {t("action.review")}
        <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
      </span>
    </Link>
  );
}
