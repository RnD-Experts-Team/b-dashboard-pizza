"use client";

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Search, Tags, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect, type SearchableSelectOption } from "@/components/shared/searchable-select";
import { useCourseStatusLabel } from "@/components/courses/shared/course-status-badge";
import { CourseTypesDialog } from "@/components/courses/shared/course-types-dialog";
import { useCoursesAccess } from "@/lib/hooks/use-courses-access";
import { useCourseTypesStore } from "@/lib/store/course-types.store";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import {
  COURSE_PROGRESS_FILTERS,
  COURSE_STATUSES,
  EMPTY_COURSE_FILTERS,
  activeFilterCount,
  type CourseListFilters,
  type CourseProgressFilter,
} from "@/lib/courses/list-url";
import type { AudienceStore, CourseStatus } from "@/types/courses.types";

/** "No filter" in a single-select: a real option, so the choice can be undone. */
const ALL = "__all__";
/** The same for the type select, whose values are ids. */
const ALL_TYPES = 0;

interface CourseFiltersProps {
  filters: CourseListFilters;
  onChange: (next: CourseListFilters) => void;
  /** From `GET course-audience`; `null` while loading or when it could not load. */
  stores: AudienceStore[] | null;
  storesLoading: boolean;
  /** Buttons at the end of the row (Refresh, New course). */
  actions?: ReactNode;
  /** Offer the Progress filter (Manage only: the reports tab has no use for it). */
  showProgress?: boolean;
  /** Offer All / Public / Private (only when the server knows public courses). */
  showVisibility?: boolean;
}

/**
 * ONE flat row of controls, like the Tickets and /employees top bars: search,
 * the filters, then Clear all and the actions. `status` and `store` are single
 * choices because that is what `GET courses` accepts. The store filter changes
 * what the counts mean (only that store's people), not which courses are listed.
 */
export function CourseFilters({ filters, onChange, stores, storesLoading, actions, showProgress, showVisibility }: CourseFiltersProps) {
  const t = useTranslations("courses.manage.filters");
  const statusLabel = useCourseStatusLabel();
  const searchId = useId();
  const tTypes = useTranslations("courses.types");
  const { canManage } = useCoursesAccess();
  const { types, status: typesStatus, load: loadTypes } = useCourseTypesStore();
  const [manageOpen, setManageOpen] = useState(false);
  useEffect(() => {
    void loadTypes();
  }, [loadTypes]);

  // Search is typed locally and committed after a pause: one request per pause.
  const [search, setSearch] = useState(filters.search);
  const debounced = useDebouncedValue(search, 400);
  useEffect(() => setSearch(filters.search), [filters.search]);
  useEffect(() => {
    if (debounced.trim() !== filters.search.trim()) onChange({ ...filters, search: debounced, page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const statusOptions = useMemo<SearchableSelectOption<string>[]>(
    () => [
      { value: ALL, label: t("allStatuses") },
      ...COURSE_STATUSES.map((s) => ({ value: s, label: statusLabel(s) })),
    ],
    [statusLabel, t],
  );
  const tCounts = useTranslations("courses.manage.list.counts");
  const progressOptions = useMemo<SearchableSelectOption<string>[]>(
    () => [
      { value: ALL, label: t("allProgress") },
      ...COURSE_PROGRESS_FILTERS.map((p) => ({ value: p, label: tCounts(p) })),
    ],
    [t, tCounts],
  );
  const visibilityOptions = useMemo<SearchableSelectOption<string>[]>(
    () => [
      { value: ALL, label: t("allVisibility") },
      { value: "public", label: t("public") },
      { value: "private", label: t("private") },
    ],
    [t],
  );
  const typeOptions = useMemo<SearchableSelectOption<number>[]>(
    () => [{ value: ALL_TYPES, label: tTypes("all") }, ...types.map((x) => ({ value: x.id, label: x.name }))],
    [types, tTypes],
  );
  const storeOptions = useMemo<SearchableSelectOption<string>[]>(
    () => [
      { value: ALL, label: t("allStores") },
      ...(stores ?? []).map((s) => ({ value: s.store_number, label: s.name || s.store_number, hint: s.store_number })),
    ],
    [stores, t],
  );

  const count = activeFilterCount(filters);
  const set = (patch: Partial<CourseListFilters>) => onChange({ ...filters, ...patch, page: 1 });

  return (
    <div className="flex flex-wrap items-center gap-2" data-slot="course-filters">
      <div className="relative min-w-48 flex-1">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={searchId}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("search")}
          aria-label={t("searchLabel")}
          className="h-9 ps-9 pe-9"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            aria-label={t("clearSearch")}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="w-full sm:w-44">
        <SearchableSelect<string>
          options={statusOptions}
          value={filters.status ?? ALL}
          onChange={(value) => set({ status: value === ALL ? null : (value as CourseStatus) })}
          searchPlaceholder={t("searchIn")}
          emptyText={t("noMatches")}
          ariaLabel={t("statusLabel")}
        />
      </div>
      {(showVisibility || filters.visibility) && (
        <div className="w-full sm:w-40">
          <SearchableSelect<string>
            options={visibilityOptions}
            value={filters.visibility ?? ALL}
            onChange={(value) => set({ visibility: value === ALL ? null : (value as "public" | "private") })}
            searchPlaceholder={t("searchIn")}
            emptyText={t("noMatches")}
            ariaLabel={t("visibilityLabel")}
          />
        </div>
      )}
      <div className="flex w-full items-center gap-1 sm:w-48">
        <div className="min-w-0 flex-1">
          <SearchableSelect<number>
            options={typeOptions}
            value={filters.courseTypeId ?? ALL_TYPES}
            onChange={(value) => set({ courseTypeId: value === ALL_TYPES ? null : value })}
            searchPlaceholder={t("searchIn")}
            emptyText={t("noMatches")}
            loading={typesStatus === "loading" && !types.length}
            // A failed type list leaves the filter off rather than blocking the page.
            disabled={typesStatus === "error" && !types.length}
            ariaLabel={tTypes("filterLabel")}
          />
        </div>
        {canManage && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0 text-muted-foreground"
              aria-label={tTypes("manage")}
              title={tTypes("manage")}
              onClick={() => setManageOpen(true)}
            >
              <Tags className="h-4 w-4" />
            </Button>
            <CourseTypesDialog open={manageOpen} onOpenChange={setManageOpen} />
          </>
        )}
      </div>
      {showProgress && (
        <div className="w-full sm:w-44">
          <SearchableSelect<string>
            options={progressOptions}
            value={filters.progress ?? ALL}
            onChange={(value) => set({ progress: value === ALL ? null : (value as CourseProgressFilter) })}
            searchPlaceholder={t("searchIn")}
            emptyText={t("noMatches")}
            ariaLabel={t("progressLabel")}
          />
        </div>
      )}
      <div className="w-full sm:w-52">
        <SearchableSelect<string>
          options={storeOptions}
          value={filters.store ?? ALL}
          onChange={(value) => set({ store: value === ALL ? null : value })}
          searchPlaceholder={t("searchIn")}
          emptyText={t("noMatches")}
          loading={storesLoading}
          // A failed store list leaves the filter off rather than blocking the page.
          disabled={!stores && !storesLoading}
          ariaLabel={t("storeLabel")}
        />
      </div>

      {count > 0 && (
        <>
          <Badge variant="secondary" className="h-6 px-2 text-xs tabular-nums">
            {t("active", { count })}
          </Badge>
          <Button
            type="button"
            variant="ghost"
            className="h-9 text-muted-foreground"
            onClick={() => {
              setSearch("");
              onChange({ ...EMPTY_COURSE_FILTERS, perPage: filters.perPage });
            }}
          >
            <X className="me-1 h-4 w-4" />
            {t("reset")}
          </Button>
        </>
      )}
      {actions}
    </div>
  );
}
