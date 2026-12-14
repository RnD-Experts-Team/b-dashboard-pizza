"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, PartyPopper } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { lessonHref } from "./lesson-state-icon";

/**
 * Shown when a lesson (video or quiz) is finished: "Lesson complete" with the
 * next lesson, or — when that was the last required one — the course-complete
 * screen. Both lesson kinds use it so they end the same way.
 */
export function LessonDonePanel({
  courseCompleted,
  nextLessonId,
  courseId,
  locale,
  courseHref,
}: {
  /** The course itself just reached "completed" (or already is). */
  courseCompleted: boolean;
  nextLessonId: number | null;
  courseId: number;
  locale: string;
  courseHref: string;
}) {
  const t = useTranslations("courses.lesson");
  const goNext = nextLessonId !== null && !courseCompleted;

  if (courseCompleted) {
    return (
      <div role="status" className="space-y-4 rounded-xl border bg-card p-5 text-center @container sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
          <PartyPopper className="h-6 w-6" aria-hidden />
        </div>
        <div className="mx-auto max-w-md space-y-1">
          <p className="font-heading text-lg font-semibold">{t("courseComplete.title")}</p>
          <p className="text-sm text-muted-foreground">{t("courseComplete.body")}</p>
        </div>
        <Button asChild>
          <Link href={courseHref}>{t("courseComplete.action")}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 @container sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
        <div className="space-y-0.5">
          <p className="text-sm font-medium">{t("complete.title")}</p>
          <p className="text-xs text-muted-foreground">{goNext ? t("complete.body") : t("complete.last")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {goNext && nextLessonId !== null && (
          <Button asChild>
            <Link href={lessonHref(locale, courseId, nextLessonId)}>
              {t("next")}
              <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
            </Link>
          </Button>
        )}
        <Button variant={goNext ? "outline" : "default"} asChild>
          <Link href={courseHref}>{t("backToCourse")}</Link>
        </Button>
      </div>
    </div>
  );
}
