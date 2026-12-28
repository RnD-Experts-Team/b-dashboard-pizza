"use client";

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Search, SlidersHorizontal, Tags, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
 * One quiet row: search, a "Filters" button holding every other choice, then the
 * actions. What is filtering shows underneath as removable chips. `status` and
 * `store` are single choices because that is what `GET courses` accepts. The store
 * filter changes what the counts mean (only that store's people), not which courses
 * are listed.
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

  const set = (patch: Partial<CourseListFilters>) => onChange({ ...filters, ...patch, page: 1 });
  const [panelOpen, setPanelOpen] = useState(false);
  const reset = () => {
    setSearch("");
    onChange({ ...EMPTY_COURSE_FILTERS, perPage: filters.perPage });
  };

  // What is narrowing the list, each removable on its own. The search box shows itself.
  const nameOf = <T extends string | number>(options: SearchableSelectOption<T>[], value: T) =>
    options.find((o) => o.value === value)?.label ?? String(value);
  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (filters.status) chips.push({ key: "status", label: nameOf(statusOptions, filters.status), clear: () => set({ status: null }) });
  if (filters.visibility)
    chips.push({ key: "visibility", label: nameOf(visibilityOptions, filters.visibility), clear: () => set({ visibility: null }) });
  if (filters.courseTypeId)
    chips.push({ key: "type", label: nameOf(typeOptions, filters.courseTypeId), clear: () => set({ courseTypeId: null }) });
  if (showProgress && filters.progress)
    chips.push({ key: "progress", label: nameOf(progressOptions, filters.progress), clear: () => set({ progress: null }) });
  if (filters.store) chips.push({ key: "store", label: nameOf(storeOptions, filters.store), clear: () => set({ store: null }) });

  return (
    <div className="space-y-2" data-slot="course-filters">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:min-w-48 sm:max-w-sm sm:flex-1">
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

        <Popover open={panelOpen} onOpenChange={setPanelOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" className="h-9 gap-1.5">
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
              {t("button")}
              {chips.length > 0 && (
                <Badge variant="secondary" className="h-5 min-w-5 px-1.5 text-xs tabular-nums">
                  {chips.length}
                </Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-3">
            <Field label={t("statusLabel")}>
              <SearchableSelect<string>
                options={statusOptions}
                value={filters.status ?? ALL}
                onChange={(value) => set({ status: value === ALL ? null : (value as CourseStatus) })}
                searchPlaceholder={t("searchIn")}
                emptyText={t("noMatches")}
                ariaLabel={t("statusLabel")}
              />
            </Field>
            {(showVisibility || filters.visibility) && (
              <Field label={t("visibilityLabel")}>
                <SearchableSelect<string>
                  options={visibilityOptions}
                  value={filters.visibility ?? ALL}
                  onChange={(value) => set({ visibility: value === ALL ? null : (value as "public" | "private") })}
                  searchPlaceholder={t("searchIn")}
                  emptyText={t("noMatches")}
                  ariaLabel={t("visibilityLabel")}
                />
              </Field>
            )}
            <Field label={tTypes("column")}>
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
            </Field>
            {showProgress && (
              <Field label={t("progressLabel")}>
                <SearchableSelect<string>
                  options={progressOptions}
                  value={filters.progress ?? ALL}
                  onChange={(value) => set({ progress: value === ALL ? null : (value as CourseProgressFilter) })}
                  searchPlaceholder={t("searchIn")}
                  emptyText={t("noMatches")}
                  ariaLabel={t("progressLabel")}
                />
              </Field>
            )}
            <Field label={t("storeLabel")}>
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
            </Field>
            {canManage && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-1.5 border-t text-muted-foreground"
                onClick={() => {
                  setPanelOpen(false);
                  setManageOpen(true);
                }}
              >
                <Tags className="h-4 w-4" aria-hidden />
                {tTypes("manage")}
              </Button>
            )}
          </PopoverContent>
        </Popover>

        <div className="ms-auto flex items-center gap-2">{actions}</div>
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.clear}
              aria-label={t("remove", { filter: chip.label })}
              className="inline-flex h-7 max-w-60 items-center gap-1 rounded-md bg-muted px-2 text-xs outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="truncate">{chip.label}</span>
              <X className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          ))}
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground" onClick={reset}>
            {t("reset")}
          </Button>
        </div>
      )}

      {canManage && <CourseTypesDialog open={manageOpen} onOpenChange={setManageOpen} />}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}
