"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Archive,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  ListChecks,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CourseStatusBadge } from "@/components/courses/shared/course-status-badge";
import { PublicBadge } from "@/components/courses/shared/public-badge";
import { RelativeTime } from "@/components/toolbox-tickets";
import { formatDueDate } from "@/lib/courses/dates";
import { formatDuration } from "@/lib/courses/format";
import { transitionAction, type CourseTransitionAction } from "@/lib/courses/status";
import type { CourseDetail, CourseStatus } from "@/types/courses.types";
import { useDueWords } from "./due-words";

const ACTION_ICON: Record<CourseTransitionAction, LucideIcon> = {
  publish: CheckCircle2,
  archive: Archive,
  restore: RotateCcw,
};

interface BuilderHeaderProps {
  course: CourseDetail;
  /** A status change is running (all buttons wait). */
  busyAction: CourseTransitionAction | null;
  onTransition: (action: CourseTransitionAction, to: CourseStatus) => void;
  /** Opens the Edit details popup (title, description, cover). */
  onEditDetails: () => void;
  /** Reads the course again. */
  onRefresh: () => void;
  refreshing: boolean;
}

/** The one thing to do next, in words: build → publish → assign. `null` once it is all done. */
function nextStep(course: CourseDetail): "addLesson" | "publish" | "assign" | null {
  if (course.status === "draft") return course.lessons_count === 0 ? "addLesson" : "publish";
  // A public course is already open to everyone: assigning it is optional.
  if (course.status === "published" && course.assignments.length === 0 && !course.is_public) return "assign";
  return null;
}

/** One number tile, in the dashboard's KPI style: small icon + caption, the value, a quiet line under it. */
function Kpi({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-lg border bg-card px-3 py-2.5">
      <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3 w-3" aria-hidden />
        {label}
      </dt>
      <dd className="mt-1.5 truncate text-xl font-semibold leading-none tabular-nums">{value}</dd>
      {hint && <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Page header in the dashboard's usual shape: title (with its status), one meta
 * line, the actions at the end, then four KPI tiles. No cover picture and no big
 * box — the cover shows in the course list and is edited in the Edit details popup.
 * The status buttons are EXACTLY the course's `allowed_transitions` (the server says
 * what it would honour), never worked out here. Archiving asks first (the page
 * does); so is publishing a public course, which notifies everyone; the rest is one click.
 */
export function BuilderHeader({ course, busyAction, onTransition, onEditDetails, onRefresh, refreshing }: BuilderHeaderProps) {
  const t = useTranslations("courses.builder");
  const locale = useLocale();
  const dueWords = useDueWords();
  const assignHref = `/${locale}/dashboard/courses/manage/${course.id}/assignments`;
  const next = nextStep(course);

  const moves = course.allowed_transitions
    .map((to) => ({ to, action: transitionAction(course.status, to) }))
    .filter((m): m is { to: CourseStatus; action: CourseTransitionAction } => m.action !== null);

  const facts = useMemo(() => {
    const videos = course.lessons.filter((l) => l.type === "video");
    const quizzes = course.lessons.filter((l) => l.type === "quiz");
    const seconds = videos.reduce((sum, l) => sum + (l.video?.duration_seconds ?? 0), 0);
    // The soonest due date still ahead, else the latest one that has passed.
    const dues = course.assignments.map((a) => a.due_date).sort();
    const today = new Date().toISOString().slice(0, 10);
    const due = dues.find((d) => d >= today) ?? dues[dues.length - 1] ?? null;
    const latest = course.assignments.map((a) => a.created_at).sort().at(-1) ?? null;
    return { videos: videos.length, quizzes: quizzes.length, seconds, due, latest };
  }, [course.lessons, course.assignments]);

  const dueText = facts.due ? dueWords(facts.due) : null;

  return (
    <div className="space-y-4" data-slot="course-builder-header">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="min-w-0 font-heading text-2xl font-bold tracking-tight break-words">{course.title}</h1>
            <CourseStatusBadge status={course.status} label={course.status_label} />
            <PublicBadge isPublic={course.is_public} />
          </div>

          {course.description ? (
            <p className="max-w-prose text-muted-foreground" dir="auto">
              {course.description}
            </p>
          ) : (
            course.is_editable && (
              <button
                type="button"
                onClick={onEditDetails}
                className="text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                {t("details.addDescription")}
              </button>
            )
          )}

          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span className="tabular-nums">#{course.id}</span>
            {course.created_by && (
              <>
                <span aria-hidden>·</span>
                <span>{t("createdBy", { name: course.created_by.name })}</span>
              </>
            )}
            <span aria-hidden>·</span>
            <span>
              {t("updated")} <RelativeTime value={course.updated_at} />
            </span>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label={t("refresh")}
            title={t("refresh")}
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </Button>
          {course.is_editable && (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={onEditDetails}>
              <Pencil className="h-3.5 w-3.5" />
              {t("details.edit")}
            </Button>
          )}
          {course.status === "published" && (
            <Button size="sm" asChild className="gap-1.5">
              <Link href={assignHref}>
                <Send className="h-3.5 w-3.5" />
                {t("assignAction")}
              </Link>
            </Button>
          )}
          {moves.map(({ to, action }) => {
            const Icon = ACTION_ICON[action];
            const running = busyAction === action;
            return (
              <Button
                key={to}
                size="sm"
                variant={action === "publish" ? "default" : "outline"}
                disabled={busyAction !== null}
                onClick={() => onTransition(action, to)}
                className="gap-1.5"
              >
                {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
                {t(`actions.${action}`)}
              </Button>
            );
          })}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi
          icon={ListChecks}
          label={t("facts.lessons")}
          value={course.lessons_count}
          hint={
            course.lessons_count === 0
              ? t("facts.noLessons")
              : t("facts.breakdown", { videos: facts.videos, quizzes: facts.quizzes })
          }
        />
        <Kpi
          icon={Clock}
          label={t("facts.videoTime")}
          value={facts.seconds > 0 ? formatDuration(facts.seconds) : "—"}
          hint={t("facts.videoTimeHint")}
        />
        <Kpi
          icon={Users}
          label={t("facts.assignments")}
          value={course.assignments.length}
          hint={
            facts.latest ? (
              <>
                {t("facts.latest")} <RelativeTime value={facts.latest} />
              </>
            ) : (
              t("facts.notAssigned")
            )
          }
        />
        <Kpi
          icon={CalendarClock}
          label={t("facts.nextDueLabel")}
          value={facts.due ? formatDueDate(facts.due, locale) : "—"}
          hint={dueText ? <span className={cn(dueText.passed && "text-destructive")}>{dueText.text}</span> : t("facts.noDue")}
        />
      </dl>

      {!course.is_editable && <p className="text-xs text-muted-foreground">{t("archivedNote")}</p>}
      {next && (
        <p role="note" className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden />
          <span>
            <span className="font-medium text-foreground">{t("next.label")}</span> {t(`next.${next}`)}
          </span>
        </p>
      )}
    </div>
  );
}
