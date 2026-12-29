"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, BookOpenCheck, ChevronRight, ChevronsUpDown, RefreshCw, SearchX } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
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
import { usePublicCourses } from "@/lib/hooks/use-public-courses";
import {
  EMPTY_COURSE_FILTERS,
  activeFilterCount,
  filtersFromParams,
  filtersToParams,
  filtersToQuery,
  type CourseListFilters,
} from "@/lib/courses/list-url";
import { needsPager, toPagerPage } from "@/lib/courses/pager";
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
  const publicSupported = usePublicCourses() === "yes";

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
        showVisibility={publicSupported}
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
          <CoursesOverview rows={list.page.data} total={list.page.total} locale={locale} />
          {needsPager(list.page.total) && (
            <TicketsPagination
              page={toPagerPage(list.page)}
              onPageChange={(page) => setFilters({ ...filters, page })}
              onPerPageChange={(perPage) => setFilters({ ...filters, perPage, page: 1 })}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** The table keeps the three numbers that need a look; each course's report has the rest. */
const COUNT_KEYS = ["assigned", "completed", "overdue"] as const;

type CountKey = (typeof COUNT_KEYS)[number];
type SortKey = "title" | CountKey | "completion";

/** Nobody assigned but people started it: "0%" would read as "nobody finished". */
function noAssignedOnly(course: Course): boolean {
  return (course.counts?.assigned ?? 0) === 0 && (course.counts?.self_started ?? 0) > 0;
}
/** `null` = the default order (see `sortCourses`). */
type SortState = { key: SortKey; dir: "asc" | "desc" } | null;

/** For ordering only: a course nobody was assigned to but people started counts as past 100%. */
function completionRank(course: Course): number {
  return noAssignedOnly(course) ? 101 : completionOf(course);
}

function sortValue(course: Course, key: SortKey): number | string {
  if (key === "title") return course.title.toLocaleLowerCase();
  if (key === "completion") return completionRank(course);
  return course.counts?.[key] ?? 0;
}

/**
 * Default order = what a manager has to look at first: courses with overdue people on
 * top (most first), then the least finished, archived ones last. A click on a header
 * replaces it. Only the courses on this page are ordered (the list is paged by the
 * server, which has no sort).
 */
function sortCourses(rows: Course[], sort: SortState, locale: string): Course[] {
  const byTitle = (a: Course, b: Course) => a.title.localeCompare(b.title, locale);
  const out = [...rows];
  if (!sort) {
    const archived = (c: Course) => (c.status === "archived" ? 1 : 0);
    return out.sort(
      (a, b) =>
        archived(a) - archived(b) ||
        (b.counts?.overdue ?? 0) - (a.counts?.overdue ?? 0) ||
        completionRank(a) - completionRank(b) ||
        byTitle(a, b),
    );
  }
  const sign = sort.dir === "asc" ? 1 : -1;
  return out.sort((a, b) => {
    const va = sortValue(a, sort.key);
    const vb = sortValue(b, sort.key);
    const diff = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), locale);
    return diff * sign || byTitle(a, b);
  });
}

function CoursesOverview({ rows, total, locale }: { rows: Course[]; total: number; locale: string }) {
  const t = useTranslations("courses.reports.overview");
  const tm = useTranslations("courses.manage.list");
  const [sort, setSort] = useState<SortState>(null);
  const sorted = useMemo(() => sortCourses(rows, sort, locale), [rows, sort, locale]);

  // Names first, numbers next, a third click goes back to the default order.
  const toggleSort = (key: SortKey) =>
    setSort((cur) => {
      const first = key === "title" ? "asc" : "desc";
      if (!cur || cur.key !== key) return { key, dir: first };
      return cur.dir === first ? { key, dir: first === "asc" ? "desc" : "asc" } : null;
    });

  return (
    <>
      <OverviewSummary rows={rows} total={total} />

      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <SortHead label={tm("course")} sortKey="title" sort={sort} onSort={toggleSort} />
                {COUNT_KEYS.map((key) => (
                  <SortHead key={key} label={tm(`counts.${key}`)} sortKey={key} sort={sort} onSort={toggleSort} end />
                ))}
                <SortHead label={t("completion")} sortKey="completion" sort={sort} onSort={toggleSort} />
                <th className="w-8 px-3 py-2">
                  <span className="sr-only">{t("open")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((course) => (
                <tr key={course.id} className="group border-t transition-colors hover:bg-muted/40">
                  <td className="w-full max-w-0 min-w-56 px-3 py-2.5">
                    <Link href={reportHref(locale, course.id)} className="flex min-w-0 items-center gap-3 outline-none">
                      <CourseCover url={course.cover_url} />
                      <span className="min-w-0">
                        <span dir="auto" className="block truncate font-medium group-hover:underline">
                          {course.title}
                        </span>
                        <SelfStarted course={course} />
                      </span>
                      {/* Published is the normal case: only the others are worth a badge. */}
                      {course.status !== "published" && (
                        <CourseStatusBadge status={course.status} label={course.status_label} />
                      )}
                    </Link>
                  </td>
                  {COUNT_KEYS.map((key) => (
                    <td key={key} className="px-3 py-2.5 text-end">
                      <Count value={course.counts?.[key]} alert={key === "overdue"} />
                    </td>
                  ))}
                  <td className="min-w-28 px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <ProgressBar value={completionOf(course)} label={t("completionLabel", { title: course.title })} className="h-1.5 flex-1" />
                      <span className="w-9 shrink-0 text-end text-xs tabular-nums">
                        {noAssignedOnly(course) ? "—" : `${completionOf(course)}%`}
                      </span>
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
        {sorted.map((course) => (
          <li key={course.id}>
            <Link
              href={reportHref(locale, course.id)}
              className="block space-y-2 rounded-lg border bg-card p-3 shadow-sm transition-colors hover:bg-muted/40"
            >
              <div className="flex items-start gap-3">
                <CourseCover url={course.cover_url} />
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="text-sm font-medium leading-snug break-words">
                    {course.title}
                  </p>
                  <SelfStarted course={course} />
                </div>
                <CourseStatusBadge status={course.status} label={course.status_label} />
              </div>
              <div className="flex items-center gap-2">
                <ProgressBar value={completionOf(course)} label={t("completionLabel", { title: course.title })} className="h-1.5 flex-1" />
                <span className="w-9 shrink-0 text-end text-xs tabular-nums">
                  {noAssignedOnly(course) ? "—" : `${completionOf(course)}%`}
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-1 border-t pt-2 text-center">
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

/** One header cell that sorts when clicked (`aria-sort` tells screen readers the state). */
function SortHead({
  label,
  sortKey,
  sort,
  onSort,
  end,
}: {
  label: string;
  sortKey: SortKey;
  sort: SortState;
  onSort: (key: SortKey) => void;
  end?: boolean;
}) {
  const t = useTranslations("courses.reports.overview");
  const active = sort?.key === sortKey ? sort.dir : null;
  const Icon = active === "asc" ? ArrowUp : active === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <th
      className={cn("px-3 py-2", end ? "text-end" : "text-start")}
      aria-sort={active === "asc" ? "ascending" : active === "desc" ? "descending" : "none"}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={t("sortBy", { column: label })}
        className={cn(
          "inline-flex items-center gap-1 rounded uppercase tracking-wider outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          end && "flex-row-reverse",
          active && "text-foreground",
        )}
      >
        {label}
        <Icon className={cn("h-3 w-3", !active && "opacity-40")} aria-hidden />
      </button>
    </th>
  );
}

/**
 * The totals of the courses on screen, in ONE card split in three: courses,
 * assignments, overdue people (and in how many courses). Red only for overdue.
 */
function OverviewSummary({ rows, total }: { rows: Course[]; total: number }) {
  const t = useTranslations("courses.reports.overview.summary");
  const locale = useLocale();
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const assigned = rows.reduce((sum, c) => sum + (c.counts?.assigned ?? 0), 0);
  const overdue = rows.reduce((sum, c) => sum + (c.counts?.overdue ?? 0), 0);
  const withOverdue = rows.filter((c) => (c.counts?.overdue ?? 0) > 0).length;

  const items = [
    { key: "courses", label: t("courses"), value: number.format(rows.length) },
    { key: "assigned", label: t("assigned"), value: number.format(assigned) },
    {
      key: "overdue",
      label: t("overdue"),
      value: number.format(overdue),
      alert: overdue > 0,
      hint: withOverdue > 0 ? t("inCourses", { count: withOverdue }) : undefined,
    },
  ];

  return (
    <div className="space-y-1.5">
      <dl className="grid grid-cols-3 divide-x rounded-xl border bg-card">
        {items.map((k) => (
          <div key={k.key} className="min-w-0 px-3 py-2.5">
            <dt className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {k.label}
            </dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className={cn("font-heading text-xl font-bold tabular-nums", k.alert && "text-destructive")}>
                {k.value}
              </span>
              {k.hint && <span className="text-xs text-muted-foreground">{k.hint}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {total > rows.length && <p className="text-xs text-muted-foreground">{t("partial", { count: rows.length })}</p>}
    </div>
  );
}

/** People who began it from the library; they are not in the assigned numbers. */
function SelfStarted({ course }: { course: Course }) {
  const t = useTranslations("courses.manage.list");
  const count = course.counts?.self_started ?? 0;
  if (count === 0) return null;
  return <span className="block text-xs text-muted-foreground">{t("selfStarted", { count })}</span>;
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
