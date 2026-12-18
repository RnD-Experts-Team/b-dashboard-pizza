"use client";

import { AlertTriangle, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { BuilderLesson, CourseReadinessProblem } from "@/types/courses.types";

/** The problems that are about the course as a whole (no lesson to pin them on). */
export function courseWideProblems(problems: CourseReadinessProblem[]): CourseReadinessProblem[] {
  return problems.filter((p) => p.problem === "no_lessons" || p.problem === "no_required_lessons");
}

/** The problems about one lesson (`video_missing`, `quiz_without_questions`). */
export function problemsForLesson(
  problems: CourseReadinessProblem[],
  lessonId: number,
): CourseReadinessProblem[] {
  return problems.filter((p) => p.lesson_id === lessonId);
}

/** One problem as a sentence. `lessonTitle` is the lesson it is about, when it has one. */
export function useProblemText() {
  const t = useTranslations("courses.builder.problems");
  return (problem: CourseReadinessProblem, lessonTitle?: string): string => {
    switch (problem.problem) {
      case "no_lessons":
        return t("no_lessons");
      case "no_required_lessons":
        return t("no_required_lessons");
      case "video_missing":
        return t("video_missing");
      case "quiz_without_questions":
        return t("quiz_without_questions");
      default:
        // A problem the server added after this was written: show it as it came.
        return lessonTitle ? `${lessonTitle}: ${String(problem.problem)}` : String(problem.problem);
    }
  };
}

interface ReadinessCardProps {
  problems: CourseReadinessProblem[];
  lessons: BuilderLesson[];
  /** Jump to the Lessons tab (the lesson-level problems are marked there). */
  onShowLessons: () => void;
  onDismiss: () => void;
}

/**
 * The answer to a refused Publish (`COURSE_NOT_READY`): everything stopping it, at
 * once, in plain words. Course-wide problems read as is; a lesson's problem names
 * its lesson. The same problems are pinned on the lesson rows in the Lessons tab.
 */
export function ReadinessCard({ problems, lessons, onShowLessons, onDismiss }: ReadinessCardProps) {
  const t = useTranslations("courses.builder.problems");
  const problemText = useProblemText();
  const titleOf = (id: number | undefined) => lessons.find((l) => l.id === id)?.title;
  const hasLessonProblem = problems.some((p) => p.lesson_id !== undefined);

  return (
    <div
      role="alert"
      className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm animate-in fade-in-0 slide-in-from-top-1"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-medium text-amber-900 dark:text-amber-200">{t("title")}</p>
          <ul className="list-disc space-y-0.5 ps-4 text-xs text-amber-900/90 dark:text-amber-200/90">
            {problems.map((problem, i) => {
              const lessonTitle = titleOf(problem.lesson_id);
              return (
                <li key={`${problem.problem}-${problem.lesson_id ?? i}`}>
                  {lessonTitle && <span className="font-medium">{lessonTitle}: </span>}
                  {problemText(problem, lessonTitle)}
                </li>
              );
            })}
          </ul>
          {hasLessonProblem && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs text-amber-900 dark:text-amber-200"
              onClick={onShowLessons}
            >
              {t("showLessons")}
            </Button>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t("dismiss")}
          className="rounded p-0.5 text-amber-900/70 hover:text-amber-900 dark:text-amber-200/70 dark:hover:text-amber-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
