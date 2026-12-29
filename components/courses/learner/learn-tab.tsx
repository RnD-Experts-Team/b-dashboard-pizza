"use client";

import { useState } from "react";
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
import { CourseListCard } from "./course-list";

/**
 * "My courses": ONE list with a To do / Completed switch (user-requested
 * 2026-12-28: three stacked tables with repeated headers read badly). To do holds
 * what is assigned (the server sorts overdue first, then nearest due date, so the
 * first row is "what to do next") followed by what the person started from the
 * library, marked as such. Every signed-in user gets this tab.
 */
export function LearnTab() {
  const t = useTranslations("courses.learn");
  const hasLibrary = usePublicCourses() === "yes";
  const { data, loading, refreshing, error, reload, refresh } = useLearningList();
  const locale = useLocale();
  const [view, setView] = useState<"todo" | "completed">("todo");

  if (loading && !data) return <LearnSkeleton />;
  if (error && !data) return <CoursesErrorState error={error} onRetry={reload} />;
  if (!data) return null;

  const overdue = data.to_do.filter((i) => i.enrollment.is_overdue).length;
  const started = data.self_started;
  const todoCount = data.to_do.length + started.length;
  const empty = todoCount === 0 && data.completed.length === 0;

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
      className="ms-auto h-8 w-8"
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
        <div className="flex">{refreshButton}</div>
        <CoursesEmptyState icon={GraduationCap} title={t("empty.title")} body={t(hasLibrary ? "empty.body" : "empty.bodyAssigned")} action={browse} />
      </div>
    );
  }

  const views = [
    { key: "todo" as const, label: t("sections.todo"), count: todoCount },
    { key: "completed" as const, label: t("sections.completed"), count: data.completed.length },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1">
        {views.map((v) => (
          <Button
            key={v.key}
            type="button"
            size="sm"
            variant={view === v.key ? "secondary" : "ghost"}
            aria-pressed={view === v.key}
            className={cn("gap-1.5", view !== v.key && "text-muted-foreground")}
            onClick={() => setView(v.key)}
          >
            {v.label}
            <span className="tabular-nums text-muted-foreground">{v.count}</span>
          </Button>
        ))}
        {overdue > 0 && (
          <span className="ms-2 text-xs font-medium text-destructive">{t("overdueCount", { count: overdue })}</span>
        )}
        {refreshButton}
      </div>

      {view === "todo" ? (
        todoCount > 0 ? (
          <CourseListCard columns={[t("columns.course"), t("columns.due"), t("columns.progress")]}>
            {data.to_do.map((item) => (
              <CourseRow key={item.enrollment.id} item={item} />
            ))}
            {started.map((item) => (
              <CourseRow key={item.enrollment.id} item={item} selfStarted />
            ))}
          </CourseListCard>
        ) : (
          <CoursesEmptyState icon={PartyPopper} title={t("caughtUp.title")} body={t("caughtUp.body")} action={browse} />
        )
      ) : data.completed.length > 0 ? (
        <CourseListCard columns={[t("columns.course"), t("columns.completed"), t("card.quiz")]}>
          {data.completed.map((item) => (
            <CompletedRow key={item.enrollment.id} item={item} />
          ))}
        </CourseListCard>
      ) : (
        <CoursesEmptyState icon={GraduationCap} title={t("noneCompleted")} />
      )}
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
