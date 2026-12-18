"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { CATEGORY_ICON } from "@/lib/perfect-day/icons";
import { cn } from "@/lib/utils";
import type { TaskCategory } from "@/types/perfect-day.types";
import { TONES, areaColors } from "@/lib/perfect-day/palette";

interface BoardToolbarProps {
  query: string;
  onQueryChange: (query: string) => void;
  /** The areas that are behind, the most behind first, with how many rows are late or due. */
  behind: ReadonlyArray<{ area: TaskCategory; behind: number }>;
  area: TaskCategory | null;
  onAreaChange: (area: TaskCategory | null) => void;
}

/** The list's top line: a search (name, subject, person), then "All areas" and a chip per area that is behind. */
export function BoardToolbar({ query, onQueryChange, behind, area, onAreaChange }: BoardToolbarProps) {
  const t = useTranslations("perfectDay.board");
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="relative w-full min-w-0 sm:w-72">
        <Search className="pointer-events-none absolute inset-y-0 start-2.5 my-auto size-3.5 text-muted-foreground" aria-hidden="true" />
        <Input value={query} onChange={(e) => onQueryChange(e.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.label")} className="h-8 ps-8 pe-7 text-xs" />
        {query && (
          <button type="button" onClick={() => onQueryChange("")} aria-label={t("search.clear")} className="absolute inset-y-0 end-2 my-auto flex size-4 items-center justify-center rounded text-muted-foreground hover:text-foreground">
            <X className="size-3" aria-hidden="true" />
          </button>
        )}
      </div>
      <AreaChips areas={behind} active={area} onChange={onAreaChange} withAll />
    </div>
  );
}

interface AreaChipsProps {
  /** The areas that are behind, the most behind first, with how many rows are late or due. */
  areas: ReadonlyArray<{ area: TaskCategory; behind: number }>;
  active: TaskCategory | null;
  onChange: (area: TaskCategory | null) => void;
  /** Leads with an "All areas" chip (on while no area is picked), even when no area is behind. */
  withAll?: boolean;
}

const CHIP_CLASS = "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[11px] transition-colors";
const chipTone = (on: boolean): string => (on ? "border-transparent bg-foreground text-background" : "border-border bg-card hover:bg-muted");

/** The area filter: one chip per area that is behind, e.g. "Cleaning 14". They wrap, never scroll sideways. */
export function AreaChips({ areas, active, onChange, withAll = false }: AreaChipsProps) {
  const t = useTranslations("perfectDay.board");
  const tArea = useTranslations("perfectDayAdmin.category");
  const shown = active !== null && !areas.some((entry) => entry.area === active) ? [...areas, { area: active, behind: 0 }] : areas;
  if (shown.length === 0 && !withAll) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {withAll && (
        <button type="button" aria-pressed={active === null} onClick={() => onChange(null)} className={cn(CHIP_CLASS, chipTone(active === null))}>
          {t("area.all")}
        </button>
      )}
      {shown.map(({ area, behind }) => {
        const Icon = CATEGORY_ICON[area];
        const on = area === active;
        return (
          <button
            key={area}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? null : area)}
            className={cn(CHIP_CLASS, chipTone(on))}
          >
            <Icon className={cn("size-3", !on && areaColors(area).text)} aria-hidden="true" />
            {tArea(area)}
            {behind > 0 && <span className={cn("tabular-nums", on ? "text-background/70" : TONES.late.text)}>{behind}</span>}
          </button>
        );
      })}
    </div>
  );
}
