"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { GraduationCap, Plus, RefreshCw, SearchX } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  CoursesEmptyState,
  CoursesErrorState,
  CoursesListSkeleton,
} from "@/components/courses/shared/courses-states";
import {
  EMPTY_COURSE_FILTERS,
  activeFilterCount,
  filtersFromParams,
  filtersToParams,
  filtersToQuery,
  matchesProgress,
  type CourseListFilters,
} from "@/lib/courses/list-url";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCourseStores } from "@/lib/hooks/use-course-stores";
import { useCoursesList } from "@/lib/hooks/use-courses-list";
import { usePublicCourses } from "@/lib/hooks/use-public-courses";
import { CourseFilters } from "./course-filters";
import { CoursesTable, courseHref } from "./courses-table";
import { CreateCourseDialog } from "./create-course-dialog";

/**
 * The Manage tab: every course HQ may see, with how many people are where. The
 * filters, the page and the page size live in the URL (next to `?tab=manage`),
 * so a filtered list survives a reload and can be linked.
 */
export function ManageTab() {
  const t = useTranslations("courses.manage");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const errorText = useCourseErrorText();

  const filters = useMemo(
    () => filtersFromParams(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const list = useCoursesList(useMemo(() => filtersToQuery(filters), [filters]));
  const { stores, loading: storesLoading } = useCourseStores();
  const [createOpen, setCreateOpen] = useState(false);

  const setFilters = useCallback(
    (next: CourseListFilters) => {
      const qs = filtersToParams(next, new URLSearchParams(searchParams.toString())).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Past the last page (a stale ?page= link, courses archived meanwhile): snap back
  // rather than show a misleading empty state.
  const lastPage = list.page?.last_page ?? 1;
  const beyondEnd = Boolean(list.page && list.page.data.length === 0 && filters.page > 1);
  useEffect(() => {
    if (beyondEnd) setFilters({ ...filters, page: Math.max(1, Math.min(lastPage, filters.page - 1)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beyondEnd, lastPage]);

  const filtered = activeFilterCount(filters) > 0;
  const publicSupported = usePublicCourses() === "yes";

  // The Progress filter is applied here (the API has none): the query asked for a
  // full page, so what is left is every course that has someone in that state.
  const visible = useMemo(() => {
    const page = list.page;
    if (!page || !filters.progress) return page;
    const data = page.data.filter((c) => matchesProgress(c, filters.progress));
    return { ...page, data, per_page: filters.perPage, current_page: 1, last_page: 1, total: data.length, from: data.length ? 1 : null, to: data.length || null };
  }, [list.page, filters.progress, filters.perPage]);
  /** More courses exist than one full page holds, so a progress filter can't see them all. */
  const progressPartial = Boolean(filters.progress && list.page && list.page.total > list.page.data.length);

  const actions = (
    <>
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
      <Button type="button" onClick={() => setCreateOpen(true)}>
        <Plus className="me-2 h-4 w-4" />
        {t("newCourse")}
      </Button>
    </>
  );

  return (
    <div className="space-y-4">
      <CourseFilters
        showVisibility={publicSupported}
        filters={filters}
        onChange={setFilters}
        stores={stores}
        storesLoading={storesLoading}
        actions={actions}
        showProgress
      />

      {(list.loading && !list.page) || beyondEnd ? (
        <CoursesListSkeleton />
      ) : list.error ? (
        <CoursesErrorState error={list.error} onRetry={() => void list.reload()} />
      ) : !visible || visible.data.length === 0 ? (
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
                {t("filters.reset")}
              </Button>
            }
          />
        ) : (
          <CoursesEmptyState
            icon={GraduationCap}
            title={t("empty.title")}
            body={t("empty.body")}
            action={
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="me-1.5 h-4 w-4" />
                {t("newCourse")}
              </Button>
            }
          />
        )
      ) : (
        <CoursesTable
          page={visible}
          refreshing={list.refreshing || list.loading}
          onChanged={() => void list.refresh()}
          onPageChange={(page) => setFilters({ ...filters, page })}
          onPerPageChange={(perPage) => setFilters({ ...filters, perPage, page: 1 })}
        />
      )}

      {progressPartial && (
        <p className="text-xs text-muted-foreground">{t("filters.progressPartial", { count: list.page?.data.length ?? 0 })}</p>
      )}

      <CreateCourseDialog
        publicSupported={publicSupported}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(course) => router.push(courseHref(locale, course.id))}
      />
    </div>
  );
}
