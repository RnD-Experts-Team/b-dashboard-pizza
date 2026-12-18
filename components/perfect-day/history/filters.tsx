"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COUNTED_FILTERS, STATUS_FILTERS, type DateRange, type HistoryFilters, type StatusFilter } from "@/lib/perfect-day/history";
import { CATEGORY_ICON } from "@/lib/perfect-day/icons";
import { cn } from "@/lib/utils";
import type { TaskCategory } from "@/types/perfect-day.types";
import { TONES } from "@/lib/perfect-day/palette";
import { AreaTile } from "../area-tile";

const ALL_AREAS = "all";

/** The small dot each status chip carries; All has none. */
const CHIP_DOT: Partial<Record<StatusFilter, string>> = {
  late: TONES.due.fill,
  missed: TONES.late.fill,
  skipped: "bg-muted-foreground/45",
  done: TONES.done.fill,
};

interface FiltersProps {
  from: string;
  to: string;
  onRange: (range: Partial<DateRange>) => void;
  filters: HistoryFilters;
  onFilters: (filters: HistoryFilters) => void;
  /** How many tasks each counted status chip would show. */
  counts: Partial<Record<StatusFilter, number>>;
  /** The areas the range has tasks in. */
  areas: readonly TaskCategory[];
  /** The name of the one task the list is narrowed to, when it is. */
  taskName: string | null;
}

/** ONE flat row: the range, the status chips, the area, and the search, which holds the one-task chip when it is on. */
export function HistoryFiltersRow({ from, to, onRange, filters, onFilters, counts, areas, taskName }: FiltersProps) {
  const t = useTranslations("perfectDay.history");
  const tArea = useTranslations("perfectDayAdmin.category");
  const options = filters.area !== null && !areas.includes(filters.area) ? [...areas, filters.area] : areas;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      <DatePicker value={from} onChange={(value) => value && onRange({ from: value })} className="w-36" />
      <span className="text-xs text-muted-foreground">{t("to")}</span>
      <DatePicker value={to} onChange={(value) => value && onRange({ to: value })} className="w-36" />

      <div role="group" aria-label={t("filters.status")} className="flex flex-wrap items-center gap-1">
        {STATUS_FILTERS.map((status) => {
          const on = filters.status === status;
          const dot = CHIP_DOT[status];
          return (
            <button
              key={status}
              type="button"
              aria-pressed={on}
              onClick={() => onFilters({ ...filters, status })}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-2 text-[11.5px] transition-colors",
                on ? "border-transparent bg-foreground text-background" : "border-border bg-card hover:bg-muted",
              )}
            >
              {dot && <span aria-hidden="true" className={cn("size-1.5 rounded-full", dot)} />}
              {t(`filters.${status}`)}
              {COUNTED_FILTERS.includes(status) && <span className={cn("tabular-nums", on ? "text-background/70" : "text-muted-foreground")}>{counts[status]}</span>}
            </button>
          );
        })}
      </div>

      <Select value={filters.area ?? ALL_AREAS} onValueChange={(value) => onFilters({ ...filters, area: value === ALL_AREAS ? null : (value as TaskCategory) })}>
        <SelectTrigger size="sm" aria-label={t("filters.area")} className="h-9 w-auto shrink-0 gap-1.5 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_AREAS}>{t("filters.allAreas")}</SelectItem>
          {options.map((area) => {
            const Icon = CATEGORY_ICON[area];
            return (
              <SelectItem key={area} value={area}>
                <span className="flex items-center gap-2">
                  <AreaTile area={area} icon={Icon} size="xs" />
                  {tArea(area)}
                </span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>

      <div className="flex h-9 min-w-28 flex-1 items-center gap-1.5 rounded-md border border-input bg-transparent px-2.5 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        {taskName && (
          <button
            type="button"
            onClick={() => onFilters({ ...filters, templateId: null })}
            aria-label={t("filters.removeTask", { name: taskName })}
            className="inline-flex h-6 max-w-40 shrink-0 items-center gap-1 rounded-full border border-border bg-muted px-2 text-[11px] font-medium hover:bg-muted/70"
          >
            <span className="truncate">{taskName}</span>
            <X className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        )}
        <input
          value={filters.query}
          onChange={(event) => onFilters({ ...filters, query: event.target.value })}
          placeholder={t("filters.searchPlaceholder")}
          aria-label={t("filters.search")}
          className="h-full min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
        />
        {filters.query && (
          <button
            type="button"
            onClick={() => onFilters({ ...filters, query: "" })}
            aria-label={t("filters.clearSearch")}
            className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
