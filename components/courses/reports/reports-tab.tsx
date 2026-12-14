"use client";

import { useCallback, useEffect, useMemo } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpenCheck, ChevronRight, RefreshCw, SearchX } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { TicketsPagination } from "@/components/toolbox-tickets";
import { CourseCover } from "@/components/courses/shared/course-cover";
import { CourseStatusBadge } from "@/components/courses/shared/course-status-badge";
import { ProgressBar } from "@/components/courses/shared/progress-bar";
import {
  CoursesEmptyState,
  CoursesErrorState,
  CoursesListSkeleton,
} from "@/components/courses/shared/courses-states";
import { CourseFilters } from "@/components/courses/manage/course-filters";
import {
  EMPTY_COURSE_FILTERS,
  activeFilterCount,
  filtersFromParams,
  filtersToParams,
  filtersToQuery,
  type CourseListFilters,
} from "@/lib/courses/list-url";
import { toPagerPage } from "@/lib/courses/pager";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCourseStores } from "@/lib/hooks/use-course-stores";
import { useCoursesList } from "@/lib/hooks/use-courses-list";
import type { Course } from "@/types/courses.types";

function reportHref(locale: string, courseId: number): string {
  return `/${locale}/dashboard/courses/reports/${courseId}`;
}

/** Completed out of assigned, as a whole percent. A course nobody has is 0, not NaN. */
function completionOf(course: Course): number {
  const assigned = course.counts?.assigned ?? 0;
  return assigned > 0 ? Math.round(((course.counts?.completed ?? 0) / assigned) * 100) : 0;
}

/**
 * The Reports tab: every course with how far people are, and a way into each
 * course's report. It is the same `GET courses` list the Manage tab reads (a
 * reports-only user may call it too), so the filters, paging and the URL keys
 * are the same — a store filter makes the numbers that store's people only.
 */
export function ReportsTab() {
  const t = useTranslations("courses.reports.overview");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const errorText = useCourseErrorText();

  const filters = useMemo(() => filtersFromParams(new URLSearchParams(searchParams.toString())), [searchParams]);
  const list = useCoursesList(useMemo(() => filtersToQuery(filters), [filters]));
  const { stores, loading: storesLoading } = useCourseStores();

  const setFilters = useCallback(
    (next: CourseListFilters) => {
      const qs = filtersToParams(next, new URLSearchParams(searchParams.toString())).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const lastPage = list.page?.last_page ?? 1;
  const beyondEnd = Boolean(list.page && list.page.data.length === 0 && filters.page > 1);
  useEffect(() => {
    if (beyondEnd) setFilters({ ...filters, page: Math.max(1, Math.min(lastPage, filters.page - 1)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beyondEnd, lastPage]);

  const filtered = activeFilterCount(filters) > 0;

  const actions = (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="h-9 w-9"
      aria-label={t("refresh")}
      title={t("refresh")}
      disabled={list.loading || list.refreshing}
      onClick={async () => {
        const err = await list.refresh();
        if (err) toast.error(errorText(err));
      }}
    >
      <RefreshCw className={cn("h-4 w-4", list.refreshing && "animate-spin")} />
    </Button>
  );

  return (
    <div className="space-y-4">
      <CourseFilters
        filters={filters}
        onChange={setFilters}
        stores={stores}
        storesLoading={storesLoading}
        actions={actions}
      />

      {(list.loading && !list.page) || beyondEnd ? (
        <CoursesListSkeleton />
      ) : list.error ? (
        <CoursesErrorState error={list.error} onRetry={() => void list.reload()} />
      ) : !list.page || list.page.data.length === 0 ? (
        filtered ? (
          <CoursesEmptyState
            icon={SearchX}
            title={t("empty.filteredTitle")}
            body={t("empty.filteredBody")}
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => setFilters({ ...EMPTY_COURSE_FILTERS, perPage: filters.perPage })}
              >
                {t("reset")}
              </Button>
            }
          />
        ) : (
          <CoursesEmptyState icon={BookOpenCheck} title={t("empty.title")} body={t("empty.body")} />
        )
      ) : (
        <div className={cn("space-y-3 transition-opacity", (list.refreshing || list.loading) && "opacity-70")}>
          <CoursesOverview rows={list.page.data} locale={locale} />
          <TicketsPagination
            page={toPagerPage(list.page)}
            onPageChange={(page) => setFilters({ ...filters, page })}
            onPerPageChange={(perPage) => setFilters({ ...filters, perPage, page: 1 })}
          />
        </div>
      )}
    </div>
  );
}

const COUNT_KEYS = ["assigned", "not_started", "in_progress", "completed", "overdue"] as const;

function CoursesOverview({ rows, locale }: { rows: Course[]; locale: string }) {
  const t = useTranslations("courses.reports.overview");
  const tm = useTranslations("courses.manage.list");

  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start">{tm("course")}</th>
                <th className="px-3 py-2 text-start">{tm("status")}</th>
                {COUNT_KEYS.map((key) => (
                  <th key={key} className="px-3 py-2 text-end">
                    {tm(`counts.${key}`)}
                  </th>
                ))}
                <th className="px-3 py-2 text-start">{t("completion")}</th>
                <th className="w-8 px-3 py-2">
                  <span className="sr-only">{t("open")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((course) => (
                <tr key={course.id} className="group border-t transition-colors hover:bg-muted/40">
                  <td className="max-w-0 min-w-56 px-3 py-2.5">
                    <Link href={reportHref(locale, course.id)} className="flex min-w-0 items-center gap-3 outline-none">
                      <CourseCover url={course.cover_url} />
                      <span dir="auto" className="min-w-0 truncate font-medium group-hover:underline">
                        {course.title}
                      </span>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">
                    <CourseStatusBadge status={course.status} label={course.status_label} />
                  </td>
                  {COUNT_KEYS.map((key) => (
                    <td key={key} className="px-3 py-2.5 text-end">
                      <Count value={course.counts?.[key]} alert={key === "overdue"} />
                    </td>
                  ))}
                  <td className="min-w-32 px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <ProgressBar value={completionOf(course)} label={t("completionLabel", { title: course.title })} className="h-1.5 flex-1" />
                      <span className="w-9 shrink-0 text-end text-xs tabular-nums">{completionOf(course)}%</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-end">
                    <Link
                      href={reportHref(locale, course.id)}
                      className="text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground"
                      aria-label={t("openReport", { title: course.title })}
                    >
                      <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ul className="space-y-2 md:hidden">
        {rows.map((course) => (
          <li key={course.id}>
            <Link
              href={reportHref(locale, course.id)}
              className="block space-y-2 rounded-lg border bg-card p-3 shadow-sm transition-colors hover:bg-muted/40"
            >
              <div className="flex items-start gap-3">
                <CourseCover url={course.cover_url} />
                <p dir="auto" className="min-w-0 flex-1 text-sm font-medium leading-snug break-words">
                  {course.title}
                </p>
                <CourseStatusBadge status={course.status} label={course.status_label} />
              </div>
              <div className="flex items-center gap-2">
                <ProgressBar value={completionOf(course)} label={t("completionLabel", { title: course.title })} className="h-1.5 flex-1" />
                <span className="w-9 shrink-0 text-end text-xs tabular-nums">{completionOf(course)}%</span>
              </div>
              <dl className="grid grid-cols-5 gap-1 border-t pt-2 text-center">
                {COUNT_KEYS.map((key) => (
                  <div key={key} className="flex min-w-0 flex-col justify-between gap-0.5">
                    <dt className="text-[9px] font-semibold uppercase leading-tight text-muted-foreground">
                      {tm(`counts.${key}`)}
                    </dt>
                    <dd className="text-sm">
                      <Count value={course.counts?.[key]} alert={key === "overdue"} />
                    </dd>
                  </div>
                ))}
              </dl>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** One number. A zero is quiet; overdue is the only red one, and only when there is some. */
function Count({ value, alert }: { value: number | undefined; alert?: boolean }) {
  if (value === undefined) return <span className="text-muted-foreground">—</span>;
  return (
    <span
      className={cn(
        "tabular-nums",
        value === 0 && "text-muted-foreground/60",
        alert && value > 0 && "font-semibold text-destructive",
      )}
    >
      {value}
    </span>
  );
}
