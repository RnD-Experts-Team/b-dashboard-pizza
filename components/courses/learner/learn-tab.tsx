"use client";

import Link from "next/link";
import { GraduationCap, Library, PartyPopper, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CoursesEmptyState, CoursesErrorState, useLoadingLabel } from "@/components/courses/shared/courses-states";
import { useLearningList } from "@/lib/hooks/use-learning-list";
import { usePublicCourses } from "@/lib/hooks/use-public-courses";
import { CompletedRow, CourseRow } from "./course-card";

/**
 * "My courses": the signed-in person's courses, as plain lists (To do = assigned,
 * Started by me = from the library, Completed), one dense row per course with a SMALL cover thumbnail at its start and
 * no grid (user-requested 2026-12-14: the big hero image and card grid were "bad
 * UI/UX"). The server sorts the to-do overdue first, then by nearest due date, so the
 * first row is "what to do next". Every signed-in user gets this tab, whatever else
 * they may do in Courses.
 */
export function LearnTab() {
  const t = useTranslations("courses.learn");
  const hasLibrary = usePublicCourses() === "yes";
  const { data, loading, refreshing, error, reload, refresh } = useLearningList();
  const locale = useLocale();

  if (loading && !data) return <LearnSkeleton />;
  if (error && !data) return <CoursesErrorState error={error} onRetry={reload} />;
  if (!data) return null;

  const overdue = data.to_do.filter((i) => i.enrollment.is_overdue).length;
  const started = data.self_started;
  const empty = data.to_do.length === 0 && started.length === 0 && data.completed.length === 0;
  // Nothing assigned but something started: that list leads, no "all caught up" box above it.
  const showTodo = data.to_do.length > 0 || started.length === 0;

  const browse = hasLibrary && (
    <Button variant="outline" size="sm" asChild className="shrink-0 gap-1.5">
      <Link href={`/${locale}/dashboard/courses?tab=library`}>
        <Library className="h-3.5 w-3.5" aria-hidden />
        {t("browse")}
      </Link>
    </Button>
  );

  const refreshButton = (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="h-8 w-8"
      aria-label={t("refresh")}
      title={t("refresh")}
      disabled={refreshing}
      onClick={() => void refresh()}
    >
      <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} aria-hidden />
    </Button>
  );

  if (empty) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">{refreshButton}</div>
        <CoursesEmptyState icon={GraduationCap} title={t("empty.title")} body={t(hasLibrary ? "empty.body" : "empty.bodyAssigned")} action={browse} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {showTodo && (
        <section className="space-y-3" aria-label={t("sections.todo")}>
          <SectionTitle title={t("sections.todo")} count={data.to_do.length} alert={overdue > 0 ? t("overdueCount", { count: overdue }) : undefined} end={refreshButton} />
          {data.to_do.length > 0 ? (
            <div className="divide-y overflow-hidden rounded-lg border bg-card">
              {data.to_do.map((item) => (
                <CourseRow key={item.enrollment.id} item={item} />
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <PartyPopper className="h-4.5 w-4.5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t("caughtUp.title")}</p>
                <p className="text-xs text-muted-foreground">{t("caughtUp.body")}</p>
              </div>
              {browse}
            </div>
          )}
        </section>
      )}

      {started.length > 0 && (
        <section className="space-y-3" aria-label={t("sections.selfStarted")}>
          <SectionTitle title={t("sections.selfStarted")} count={started.length} end={showTodo ? undefined : refreshButton} />
          <div className="divide-y overflow-hidden rounded-lg border bg-card">
            {started.map((item) => (
              <CourseRow key={item.enrollment.id} item={item} />
            ))}
          </div>
        </section>
      )}

      {data.completed.length > 0 && (
        <section className="space-y-3" aria-label={t("sections.completed")}>
          <SectionTitle title={t("sections.completed")} count={data.completed.length} />
          <div className="divide-y overflow-hidden rounded-lg border bg-card">
            {data.completed.map((item) => (
              <CompletedRow key={item.enrollment.id} item={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function SectionTitle({ title, count, alert, end }: { title: string; count: number; alert?: string; end?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="font-heading flex items-center gap-2 text-base font-semibold">
        {title}
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
          {count}
        </span>
        {alert && (
          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">{alert}</span>
        )}
      </h2>
      {end}
    </div>
  );
}

function LearnSkeleton() {
  const loadingLabel = useLoadingLabel();
  return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label={loadingLabel}>
      <Skeleton className="h-5 w-24" />
      <div className="divide-y overflow-hidden rounded-lg border">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <Skeleton className="h-5 w-5 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-3 w-64 max-w-full" />
            </div>
            <Skeleton className="h-8 w-20 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}
