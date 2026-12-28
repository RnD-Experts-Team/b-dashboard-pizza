"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { CourseCover } from "@/components/courses/shared/course-cover";
import { ProgressBar } from "@/components/courses/shared/progress-bar";
import { clampPercent, formatScore } from "@/lib/courses/format";
import type { LearnerCourseItem } from "@/types/courses.types";
import { LEARNER_COLUMNS } from "./course-list";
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

const ROW = cn(
  "group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
  LEARNER_COLUMNS,
);

const BUTTON =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md border px-3 text-xs font-medium transition-colors group-hover:bg-muted";

/** The cover, the title, and one quiet line saying what it is. */
function CourseName({ item, note, children }: { item: LearnerCourseItem; note?: string; children?: React.ReactNode }) {
  const t = useTranslations("courses.learn");
  const { course, enrollment } = item;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <CourseCover url={course.cover_url} />
      <div className="min-w-0">
        <h3 dir="auto" className="truncate text-sm font-medium group-hover:underline">
          {course.title}
        </h3>
        <p className="truncate text-xs text-muted-foreground">
          {[note, course.course_type?.name, t("card.lessonsDone", { total: enrollment.required_total })]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {children}
      </div>
    </div>
  );
}

/**
 * One course still to do: what it is, when it is due, how far along, and ONE
 * button that says what happens (Start or Continue). The whole row is the link.
 * The server sorts overdue first, so the first row is what to do next. Only an
 * overdue due date is red.
 */
export function CourseRow({ item, selfStarted }: { item: LearnerCourseItem; selfStarted?: boolean }) {
  const t = useTranslations("courses.learn");
  const locale = useLocale();
  const { course, enrollment } = item;
  const pct = percentOf(item);
  const started = enrollment.status === "in_progress" || enrollment.required_done > 0;
  // Not started is a word's worth of news, not an empty bar.
  const progress = started && pct > 0 && (
    <div className="flex items-center gap-2">
      <ProgressBar value={pct} label={t("card.progressLabel", { title: course.title })} className="h-1.5" />
      <span className="w-9 shrink-0 text-end text-xs tabular-nums text-muted-foreground">{pct}%</span>
    </div>
  );

  return (
    <Link href={learnerCourseHref(locale, course.id)} className={ROW}>
      <div className="min-w-0 flex-1">
        <CourseName item={item} note={selfStarted ? t("sections.selfStarted") : undefined}>
          <div className="mt-1 space-y-1 @[640px]:hidden">
            <DueChip enrollment={enrollment} />
            {progress}
          </div>
        </CourseName>
      </div>
      <div className="hidden min-w-0 text-xs text-muted-foreground empty:before:content-['—'] @[640px]:block">
        <DueChip enrollment={enrollment} />
      </div>
      <div className="hidden @[640px]:block">{progress || <span className="text-xs text-muted-foreground">—</span>}</div>
      <span className={BUTTON}>
        {started ? t("action.continue") : t("action.start")}
        <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
      </span>
    </Link>
  );
}

/** A finished course: what it is, when it was finished, the quiz score, Review. */
export function CompletedRow({ item }: { item: LearnerCourseItem }) {
  const t = useTranslations("courses.learn");
  const locale = useLocale();
  const { course, enrollment } = item;
  const score = formatScore(enrollment.quiz_score, locale);

  return (
    <Link href={learnerCourseHref(locale, course.id)} className={ROW}>
      <div className="min-w-0 flex-1">
        <CourseName item={item}>
          <div className="mt-1 @[640px]:hidden">
            <DueChip enrollment={enrollment} />
          </div>
        </CourseName>
      </div>
      <div className="hidden min-w-0 text-xs text-muted-foreground empty:before:content-['—'] @[640px]:block">
        <DueChip enrollment={enrollment} />
      </div>
      <span className="hidden text-sm tabular-nums @[640px]:block">
        {score || <span className="text-muted-foreground">—</span>}
      </span>
      <span className={BUTTON}>
        {t("action.review")}
        <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
      </span>
    </Link>
  );
}
