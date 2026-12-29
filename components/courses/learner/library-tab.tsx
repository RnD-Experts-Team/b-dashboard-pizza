"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, Library, Loader2, RefreshCw, Search, SearchX, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect, type SearchableSelectOption } from "@/components/shared/searchable-select";
import { CourseCover } from "@/components/courses/shared/course-cover";
import {
  CoursesEmptyState,
  CoursesErrorState,
  CoursesListSkeleton,
} from "@/components/courses/shared/courses-states";
import { ProgressBar } from "@/components/courses/shared/progress-bar";
import { TicketsPagination } from "@/components/toolbox-tickets";
import { clampPercent } from "@/lib/courses/format";
import {
  EMPTY_COURSE_FILTERS,
  filtersFromParams,
  filtersToParams,
  type CourseListFilters,
} from "@/lib/courses/list-url";
import { needsPager, toPagerPage } from "@/lib/courses/pager";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCourseLibrary } from "@/lib/hooks/use-course-library";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useLocaleDir } from "@/lib/hooks/use-locale-dir";
import { useStartCourse } from "@/lib/hooks/use-start-course";
import { useCourseTypesStore } from "@/lib/store/course-types.store";
import type { CourseLibraryItem, CourseLibraryQuery } from "@/types/courses.types";
import { learnerCourseHref } from "./course-card";
import { CourseListCard, LEARNER_COLUMNS } from "./course-list";
import { DueChip } from "./due-chip";

/** The type select's "every type" (its values are ids). */
const ALL_TYPES = 0;

/**
 * The course library: every public course, for every signed-in user. Dense rows
 * like "My courses" (no card grid), each with ONE button: Start, Continue or
 * Review. Search, type, page and page size live in the URL, so Back returns to
 * the same place.
 */
export function LibraryTab() {
  const t = useTranslations("courses.library");
  const tLearn = useTranslations("courses.learn");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const errorText = useCourseErrorText();

  const filters = useMemo(
    () => filtersFromParams(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const query = useMemo<CourseLibraryQuery>(
    () => ({
      search: filters.search.trim() || undefined,
      course_type_id: filters.courseTypeId ?? undefined,
      page: filters.page,
      per_page: filters.perPage,
    }),
    [filters],
  );
  const list = useCourseLibrary(query);
  const { startingId, start } = useStartCourse();

  const setFilters = useCallback(
    (next: CourseListFilters) => {
      const qs = filtersToParams(next, new URLSearchParams(searchParams.toString())).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Past the last page (a stale ?page= link, a course made private meanwhile): step back.
  const beyondEnd = Boolean(list.page && list.page.data.length === 0 && filters.page > 1);
  const lastPage = list.page?.last_page ?? 1;
  useEffect(() => {
    if (beyondEnd) setFilters({ ...filters, page: Math.max(1, Math.min(lastPage, filters.page - 1)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beyondEnd, lastPage]);

  const open = async (courseId: number) => {
    const err = await start(courseId);
    if (!err) {
      router.push(learnerCourseHref(locale, courseId));
      return;
    }
    if (err.code === "CANCELLED") return;
    // 404: it stopped being public or published since the list was read.
    toast.error(err.code === "NOT_FOUND" ? t("gone") : errorText(err));
    if (err.code === "NOT_FOUND") void list.refresh();
  };

  const filtered = Boolean(filters.search.trim() || filters.courseTypeId);
  const clear = () => setFilters({ ...EMPTY_COURSE_FILTERS, perPage: filters.perPage });

  return (
    <div className="space-y-4">
      <LibraryToolbar
        filters={filters}
        onChange={setFilters}
        refreshing={list.refreshing}
        disabled={list.loading || list.refreshing}
        onRefresh={async () => {
          const err = await list.refresh();
          if (err) toast.error(errorText(err));
        }}
      />

      {list.error?.code === "NOT_FOUND" ? (
        // The server has no library route yet: say so, not "this course doesn't exist".
        <CoursesEmptyState icon={Library} title={t("unavailable.title")} body={t("unavailable.body")} />
      ) : list.error ? (
        <CoursesErrorState error={list.error} onRetry={() => void list.reload()} />
      ) : !list.page ? (
        <CoursesListSkeleton />
      ) : list.page.data.length === 0 ? (
        filtered ? (
          <CoursesEmptyState
            icon={SearchX}
            title={t("noMatches.title")}
            body={t("noMatches.body")}
            action={
              <Button variant="outline" size="sm" onClick={clear}>
                {t("clear")}
              </Button>
            }
          />
        ) : (
          <CoursesEmptyState icon={Library} title={t("empty.title")} body={t("empty.body")} />
        )
      ) : (
        <>
          <CourseListCard
            columns={[tLearn("columns.course"), tLearn("columns.due"), tLearn("columns.progress")]}
            className={cn(list.loading && "opacity-60")}
          >
            {list.page.data.map((item) => (
              <LibraryRow
                key={item.course.id}
                item={item}
                href={learnerCourseHref(locale, item.course.id)}
                starting={startingId === item.course.id}
                disabled={startingId !== null}
                onStart={() => void open(item.course.id)}
              />
            ))}
          </CourseListCard>
          {needsPager(list.page.total) && (
            <TicketsPagination
              page={toPagerPage(list.page)}
              onPageChange={(page) => setFilters({ ...filters, page })}
              onPerPageChange={(perPage) => setFilters({ ...filters, perPage, page: 1 })}
            />
          )}
        </>
      )}
    </div>
  );
}

function LibraryToolbar({
  filters,
  onChange,
  refreshing,
  disabled,
  onRefresh,
}: {
  filters: CourseListFilters;
  onChange: (next: CourseListFilters) => void;
  refreshing: boolean;
  disabled: boolean;
  onRefresh: () => void;
}) {
  const t = useTranslations("courses.library");
  const tTypes = useTranslations("courses.types");
  const searchId = useId();
  const { types, load } = useCourseTypesStore();
  // The type list may be refused to a learner: then there is simply no type filter.
  useEffect(() => {
    void load();
  }, [load]);

  // Search is typed locally and committed after a pause: one request per pause.
  const [search, setSearch] = useState(filters.search);
  const debounced = useDebouncedValue(search, 400);
  useEffect(() => setSearch(filters.search), [filters.search]);
  useEffect(() => {
    if (debounced.trim() !== filters.search.trim()) onChange({ ...filters, search: debounced, page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const typeOptions = useMemo<SearchableSelectOption<number>[]>(
    () => [{ value: ALL_TYPES, label: tTypes("all") }, ...types.map((x) => ({ value: x.id, label: x.name }))],
    [types, tTypes],
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-auto sm:min-w-48 sm:max-w-sm sm:flex-1">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id={searchId}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="h-9 ps-9 pe-9"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            aria-label={t("clearSearch")}
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </div>
      {types.length > 0 && (
        <div className="min-w-0 flex-1 sm:w-48 sm:flex-none">
          <SearchableSelect<number>
            options={typeOptions}
            value={filters.courseTypeId ?? ALL_TYPES}
            onChange={(value) => onChange({ ...filters, courseTypeId: value === ALL_TYPES ? null : value, page: 1 })}
            searchPlaceholder={t("searchTypes")}
            emptyText={t("noTypes")}
            ariaLabel={tTypes("filterLabel")}
          />
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="ms-auto h-9 w-9"
        aria-label={t("refresh")}
        title={t("refresh")}
        disabled={disabled}
        onClick={onRefresh}
      >
        <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} aria-hidden />
      </Button>
    </div>
  );
}

const ACTION = "inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md border px-3 text-xs font-medium transition-colors";

/** One course: what it is, how far the caller is, and what the button does. */
function LibraryRow({
  item,
  href,
  starting,
  disabled,
  onStart,
}: {
  item: CourseLibraryItem;
  href: string;
  starting: boolean;
  disabled: boolean;
  onStart: () => void;
}) {
  const t = useTranslations("courses.library");
  const tLearn = useTranslations("courses.learn");
  const pageDir = useLocaleDir();
  const { course, enrollment } = item;
  const completed = enrollment?.status === "completed";
  const pct = enrollment
    ? clampPercent(
        enrollment.required_total > 0
          ? (enrollment.required_done / enrollment.required_total) * 100
          : enrollment.progress_percent,
      )
    : 0;

  const progress = enrollment && !completed && (
    <span className="flex items-center gap-2">
      <ProgressBar value={pct} label={tLearn("card.progressLabel", { title: course.title })} className="h-1.5" />
      <span className="w-9 shrink-0 text-end text-xs tabular-nums text-muted-foreground">{pct}%</span>
    </span>
  );
  const none = <span className="text-xs text-muted-foreground">—</span>;

  const body = (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <CourseCover url={course.cover_url} />
        <div className="min-w-0">
          <h3 dir="auto" className="truncate text-sm font-medium">
            {course.title}
          </h3>
          <p className="truncate text-xs text-muted-foreground">
            {[course.course_type?.name, t("lessons", { count: course.lessons_count })].filter(Boolean).join(" · ")}
          </p>
          {course.description && (
            // Its own direction (so the ellipsis falls at its end), on the page's side.
            <p dir="auto" className={cn("truncate text-xs text-muted-foreground", pageDir === "rtl" ? "text-right" : "text-left")}>
              {course.description}
            </p>
          )}
          {enrollment && (
            <div className="mt-1 space-y-1 @[640px]:hidden">
              <DueChip enrollment={enrollment} />
              {progress}
            </div>
          )}
        </div>
      </div>
      <div className="hidden min-w-0 text-xs text-muted-foreground empty:before:content-['—'] @[640px]:block">{enrollment && <DueChip enrollment={enrollment} />}</div>
      <div className="hidden @[640px]:block">{progress || none}</div>
    </>
  );

  // Not started: the row is not a link (there is no course page without an enrollment yet).
  if (!enrollment) {
    return (
      <div className={cn("flex items-center gap-3 px-3 py-2.5", LEARNER_COLUMNS)}>
        {body}
        <button
          type="button"
          onClick={onStart}
          disabled={disabled}
          aria-label={t("startCourse", { title: course.title })}
          className={cn(ACTION, "hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60")}
        >
          {starting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
          {tLearn("action.start")}
        </button>
      </div>
    );
  }

  return (
    <Link
      href={href}
      className={cn(
        "group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        LEARNER_COLUMNS,
      )}
    >
      {body}
      <span className={cn(ACTION, "group-hover:bg-muted")}>
        {completed ? tLearn("action.review") : tLearn("action.continue")}
        <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
      </span>
    </Link>
  );
}
