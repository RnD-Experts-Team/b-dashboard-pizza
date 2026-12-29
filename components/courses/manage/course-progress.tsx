"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { CourseCounts } from "@/types/courses.types";

/**
 * Where the course's people are, in ONE cell: a bar split into completed / in
 * progress / not started, a line of words under it, and a red "N overdue" only
 * when there is some. `overdue` overlaps the other three (an open enrolment past
 * its date), so it is never part of the bar.
 *
 * Neutral on purpose (shades of the foreground colour): the words carry the
 * meaning, never the colour alone.
 */
const SEGMENTS = [
  { key: "completed", fill: "bg-foreground/80", dot: "bg-foreground/80" },
  { key: "in_progress", fill: "bg-foreground/45", dot: "bg-foreground/45" },
  { key: "not_started", fill: "bg-muted-foreground/20", dot: "bg-muted-foreground/30" },
] as const;

export function CourseProgress({
  counts,
  className,
  compact,
}: {
  counts: CourseCounts | undefined;
  className?: string;
  /** Bar and one line only: no legend (the table; the Reports tab has the detail). */
  compact?: boolean;
}) {
  const t = useTranslations("courses.manage.list");

  if (!counts) return <span className="text-muted-foreground">—</span>;
  // People who started it from the library are not in any assigned number.
  const selfStarted = counts.self_started ?? 0;
  if (counts.assigned === 0) {
    return (
      <span className={cn("text-xs text-muted-foreground", className)}>
        {selfStarted > 0 ? t("selfStarted", { count: selfStarted }) : t("notAssigned")}
      </span>
    );
  }

  const total = counts.assigned;
  const summary = t("progressSummary", { done: counts.completed, total });
  const parts = SEGMENTS.filter((s) => counts[s.key] > 0);

  return (
    <div className={cn("min-w-36 space-y-1.5", className)} data-slot="course-progress">
      <div
        role="img"
        aria-label={`${summary}. ${parts.map((s) => `${counts[s.key]} ${t(`counts.${s.key}`)}`).join(", ")}${
          counts.overdue > 0 ? `. ${t("overdueCount", { count: counts.overdue })}` : ""
        }`}
        className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        {parts.map((s) => (
          <div
            key={s.key}
            className={cn("h-full", s.fill)}
            style={{ width: `${(counts[s.key] / total) * 100}%` }}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] leading-tight text-muted-foreground">
        <span className="font-medium tabular-nums text-foreground">{summary}</span>
        {counts.overdue > 0 && (
          <span className="font-semibold tabular-nums text-destructive">
            {t("overdueCount", { count: counts.overdue })}
          </span>
        )}
        {selfStarted > 0 && <span className="tabular-nums">{t("selfStarted", { count: selfStarted })}</span>}
      </div>
      <ul
        className={cn("flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] leading-tight text-muted-foreground", compact && "hidden")}
        aria-hidden
      >
        {parts.map((s) => (
          <li key={s.key} className="flex items-center gap-1">
            <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />
            <span className="tabular-nums">
              {counts[s.key]} {t(`counts.${s.key}`).toLowerCase()}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
