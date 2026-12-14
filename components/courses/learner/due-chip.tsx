"use client";

import { CalendarClock, CheckCircle2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { dueTone, formatDueDate } from "@/lib/courses/dates";
import type { LearnerEnrollment } from "@/types/courses.types";

/**
 * When a course is due, in words. Low on colour: only an overdue course is red;
 * "due today / soon / later" are plain. Overdue follows the server's flag, the
 * rest is just calendar wording (the UTC date, never converted to local time).
 */
export function DueChip({
  enrollment,
  className,
}: {
  enrollment: Pick<LearnerEnrollment, "due_date" | "is_overdue" | "status" | "completed_at">;
  className?: string;
}) {
  const t = useTranslations("courses.learn.due");
  const locale = useLocale();

  if (enrollment.status === "completed") {
    return (
      <span className={cn("inline-flex items-center gap-1 text-xs text-muted-foreground", className)}>
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
        {enrollment.completed_at
          ? t("completedOn", { date: formatDueDate(enrollment.completed_at, locale) })
          : t("completed")}
      </span>
    );
  }

  const { tone, days } = dueTone(enrollment.due_date, enrollment.is_overdue);
  if (tone === "none") return null;

  const date = formatDueDate(enrollment.due_date, locale);
  const text =
    tone === "overdue"
      ? t("overdue", { date })
      : tone === "today"
        ? t("today")
        : tone === "soon"
          ? t("inDays", { days: days ?? 0 })
          : t("on", { date });

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs",
        tone === "overdue" ? "font-medium text-destructive" : "text-muted-foreground",
        className,
      )}
    >
      <CalendarClock className="h-3.5 w-3.5" aria-hidden />
      {text}
    </span>
  );
}
