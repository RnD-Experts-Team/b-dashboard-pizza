"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { clampPercent } from "@/lib/courses/format";
import type { PersonCourseReport, PersonLessonReport } from "@/types/courses.types";
import { DueDateText, EnrollmentStatusCell, OnTimeText, ScoreText, TimestampText } from "./report-cells";

type LessonState = "done" | "partial" | "none";

function stateOf(lesson: PersonLessonReport): LessonState {
  if (lesson.completed_at) return "done";
  if ((lesson.video && lesson.video.watched_seconds > 0) || (lesson.quiz && lesson.quiz.attempts_used > 0)) return "partial";
  return "none";
}

const STATE_BAR: Record<LessonState, string> = {
  done: "bg-emerald-500",
  partial: "bg-sky-500",
  none: "bg-muted-foreground/25",
};

/**
 * The top of one person's report: a ring with how much of the required work is
 * done, a strip with one segment per lesson (done / started / not started — each
 * jumps to that lesson below), and the dates and results as a plain divided list.
 */
export function PersonOverview({ data }: { data: PersonCourseReport }) {
  const t = useTranslations("courses.reports.person");
  const { enrollment, lessons } = data;
  const ordered = [...lessons].filter((l) => !l.removed).sort((a, b) => a.position - b.position);
  const doneLessons = ordered.filter((l) => l.completed_at).length;
  const percent = clampPercent(enrollment.progress_percent);

  const rows: { key: string; label: string; value: React.ReactNode }[] = [
    { key: "status", label: t("status"), value: <EnrollmentStatusCell status={enrollment.status} isOverdue={enrollment.is_overdue} /> },
    // A self-started course has no due date: no row for it.
    ...(enrollment.due_date
      ? [{ key: "due", label: t("due"), value: <DueDateText value={enrollment.due_date} /> }]
      : []),
    { key: "quiz", label: t("quizScore"), value: <ScoreText score={enrollment.quiz_score} /> },
    { key: "started", label: t("started"), value: <TimestampText value={enrollment.started_at} /> },
    { key: "last", label: t("lastActivity"), value: <TimestampText value={enrollment.last_activity_at} /> },
  ];
  if (enrollment.completed_at) {
    rows.push({
      key: "completed",
      label: t("completed"),
      value: (
        <span className="flex flex-col items-end">
          <TimestampText value={enrollment.completed_at} />
          <OnTimeText completedOnTime={enrollment.completed_on_time} />
        </span>
      ),
    });
  }
  if (enrollment.cancelled_at) {
    rows.push({ key: "cancelled", label: t("unassignedOn"), value: <TimestampText value={enrollment.cancelled_at} /> });
  }

  return (
    <div className="@container">
    <section
      aria-label={t("status")}
      className="grid gap-px overflow-hidden rounded-xl border bg-border @3xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]"
    >
      <div className="space-y-5 bg-card p-5">
        <div className="flex flex-col items-center gap-5 @lg:flex-row">
          <Ring value={percent} caption={t("progress")} />
          <div className="min-w-0 flex-1 space-y-1 text-center @lg:text-start">
            <p className="font-heading text-3xl font-bold tabular-nums">
              {enrollment.required_done}
              <span className="text-lg font-semibold text-muted-foreground"> / {enrollment.required_total}</span>
            </p>
            <p className="text-sm text-muted-foreground">{t("requiredDoneLabel")}</p>
          </div>
        </div>

        {ordered.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t("glance")}</p>
              <p className="text-xs tabular-nums text-muted-foreground">{t("lessonsDone", { done: doneLessons, total: ordered.length })}</p>
            </div>
            <ol className="flex gap-1" aria-label={t("glance")}>
              {ordered.map((lesson, i) => {
                const state = stateOf(lesson);
                return (
                  <li key={lesson.id} className="min-w-0 flex-1">
                    <a
                      href={`#lesson-${lesson.id}`}
                      title={`${i + 1}. ${lesson.title}`}
                      className="group block space-y-1 outline-none"
                    >
                      <span className={cn("block h-2 rounded-full transition-opacity group-hover:opacity-70 group-focus-visible:ring-2 group-focus-visible:ring-ring", STATE_BAR[state])} />
                      <span className="block text-center text-[10px] tabular-nums text-muted-foreground">{i + 1}</span>
                    </a>
                  </li>
                );
              })}
            </ol>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              {(["done", "partial", "none"] as const).map((s) => (
                <li key={s} className="flex items-center gap-1.5">
                  <span className={cn("h-2 w-2 rounded-full", STATE_BAR[s])} aria-hidden />
                  {t(`state.${s}`)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <dl className="divide-y bg-card px-5 py-1 text-sm">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{r.label}</dt>
            <dd className="min-w-0 text-end">{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
    </div>
  );
}

/** One-colour ring (SVG, theme colours). The wrapper mirrors it in RTL so it fills the way the page reads. */
function Ring({ value, caption }: { value: number; caption: string }) {
  const R = 52;
  const C = 2 * Math.PI * R;
  return (
    <div className="relative h-36 w-36 shrink-0">
      <div className="h-full w-full rtl:-scale-x-100">
        <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" role="img" aria-label={`${caption}: ${value}%`}>
          <circle cx="64" cy="64" r={R} fill="none" strokeWidth="12" className="stroke-muted" />
          {value > 0 && (
            <circle
              cx="64"
              cy="64"
              r={R}
              fill="none"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${(value / 100) * C} ${C}`}
              className={cn(value >= 100 ? "stroke-emerald-500" : "stroke-sky-500", "transition-[stroke-dasharray] duration-500")}
            />
          )}
        </svg>
      </div>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-heading text-3xl font-bold tabular-nums">{value}%</span>
        <span className="mt-0.5 max-w-[5.5rem] text-center text-[9px] font-semibold uppercase leading-tight tracking-wider text-muted-foreground">
          {caption}
        </span>
      </div>
    </div>
  );
}
