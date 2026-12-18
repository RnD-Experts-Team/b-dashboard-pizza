"use client";

import { TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { ProgressBar } from "@/components/courses/shared/progress-bar";
import { ENROLLMENT_VISUALS, isEnrollmentStatus } from "@/components/courses/learner/enrollment-status";
import { formatDueDate, formatTimestamp } from "@/lib/courses/dates";
import { clampPercent, formatScore } from "@/lib/courses/format";

/* Small pieces every report screen draws the same way. Low on colour: only
   "overdue" and a failed score are red; "late" is a plain word and the skip
   warning is the one amber mark — the word and the icon do the telling. */

/** The enrollment's status as icon + word, with a red "Overdue" next to it when the server says so. */
export function EnrollmentStatusCell({ status, isOverdue }: { status: string; isOverdue?: boolean }) {
  const t = useTranslations("courses.enrollment");
  const known = isEnrollmentStatus(status);
  const visual = known ? ENROLLMENT_VISUALS[status] : null;
  const Icon = visual?.icon;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={cn("inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium", visual?.className)}>
        {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
        {known ? t(status) : status}
      </span>
      {isOverdue && (
        <span className="whitespace-nowrap rounded-full border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-destructive">
          {t("overdue")}
        </span>
      )}
    </span>
  );
}

/** A due date as the calendar date it is (UTC, never shifted to the viewer's zone). */
export function DueDateText({ value, className }: { value: string | null | undefined; className?: string }) {
  const locale = useLocale();
  if (!value) return <span className="text-muted-foreground">—</span>;
  return <span className={cn("whitespace-nowrap tabular-nums", className)}>{formatDueDate(value, locale)}</span>;
}

/** A moment in time (completed, last activity); "—" when there is none. */
export function TimestampText({ value, className }: { value: string | null | undefined; className?: string }) {
  const locale = useLocale();
  const text = formatTimestamp(value, locale);
  if (!text) return <span className="text-muted-foreground">—</span>;
  return <span className={cn("whitespace-nowrap tabular-nums", className)}>{text}</span>;
}

/** A progress percentage with its bar. */
export function ProgressCell({ percent, label }: { percent: number; label: string }) {
  const value = clampPercent(percent);
  return (
    <div className="flex min-w-24 items-center gap-2">
      <ProgressBar value={value} label={label} className="h-1.5 flex-1" />
      <span className="w-9 shrink-0 text-end text-xs tabular-nums">{value}%</span>
    </div>
  );
}

/** A quiz score; "—" when no quiz was taken. */
export function ScoreText({ score, passed }: { score: number | null | undefined; passed?: boolean }) {
  const locale = useLocale();
  const text = formatScore(score, locale);
  if (!text) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={cn("tabular-nums", passed === false && "text-destructive")}>
      {text}
    </span>
  );
}

/** Finished on time / late. Only for a completed enrollment (`null` = not applicable). */
export function OnTimeText({ completedOnTime }: { completedOnTime: boolean | null | undefined }) {
  const t = useTranslations("courses.reports.onTime");
  if (completedOnTime === null || completedOnTime === undefined) return null;
  return (
    <span className="text-[11px] text-muted-foreground">{completedOnTime ? t("yes") : t("late")}</span>
  );
}

/**
 * Tried to jump ahead or play faster than real time. Zero is normal and drawn
 * quietly; anything else gets a small warning with the numbers.
 */
export function SkipsCell({ skipAttempts, ignoredSeconds }: { skipAttempts: number; ignoredSeconds: number }) {
  const t = useTranslations("courses.reports.skips");
  if (skipAttempts <= 0 && ignoredSeconds <= 0) {
    return <span className="text-muted-foreground/60">0</span>;
  }
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium tabular-nums text-amber-700 dark:text-amber-400"
      title={t("title", { attempts: skipAttempts, seconds: Math.round(ignoredSeconds) })}
    >
      <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
      {skipAttempts}
      <span className="sr-only">{t("title", { attempts: skipAttempts, seconds: Math.round(ignoredSeconds) })}</span>
    </span>
  );
}

/** The page of one person in one course. */
export function personReportHref(locale: string, courseId: number, userId: number): string {
  return `/${locale}/dashboard/courses/reports/${courseId}/people/${userId}`;
}
