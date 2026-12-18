"use client";

import { useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { FilterMulti } from "@/components/maintenance-tickets/list/filter-multi";
import { StoreMultiSelect, type StoreOption } from "@/components/perfect-day-admin/store-multi-select";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ReviewFilters } from "@/lib/hooks/use-task-review";
import { matchPeriod, PERIOD_PRESETS, presetRange, type DateRange, type TemplateChoice } from "@/lib/perfect-day/review";
import { clockTime } from "@/lib/perfect-day/when";
import { upperFirst, usePeriodText } from "./kit";

/* ────────────────────────────────────────────────────────────────────────── */
/*  One flat filter row: Period, Stores, Tasks, Clear, and "as of 13:13".     */
/*  All of it lives in the URL (see useReviewFilters). No cap on the range.   */
/* ────────────────────────────────────────────────────────────────────────── */

function PeriodFilter({ range, onChange }: { range: DateRange; onChange: (range: DateRange) => void }) {
  const t = useTranslations("perfectDayReview");
  const [open, setOpen] = useState(false);
  const active = matchPeriod(range);
  const { title } = usePeriodText(range);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 gap-1.5 font-normal">
          <CalendarDays className="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span className="text-muted-foreground">{t("filters.period")}:</span>
          <span>{title}</span>
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto space-y-3 p-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("filters.period")}>
          {PERIOD_PRESETS.map((preset) => (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={active === preset ? "default" : "outline"}
              className="h-8"
              onClick={() => {
                onChange(presetRange(preset));
                setOpen(false);
              }}
            >
              {upperFirst(t(`period.${preset}`))}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <DatePicker value={range.from} onChange={(v) => v && onChange({ from: v, to: v > range.to ? v : range.to })} className="w-36" />
          <DatePicker value={range.to} onChange={(v) => v && onChange({ from: v < range.from ? v : range.from, to: v })} className="w-36" />
        </div>
      </PopoverContent>
    </Popover>
  );
}

interface FilterRowProps {
  filters: ReviewFilters;
  /** The stores the user may review. */
  storeOptions: StoreOption[];
  /** Every template seen so far. */
  templates: TemplateChoice[];
  /** The server clock (ISO) of the answer on screen; null before the first one. */
  asOf: string | null;
  /** The range still runs today: the page asks again every minute. */
  live: boolean;
}

export function FilterRow({ filters, storeOptions, templates, asOf, live }: FilterRowProps) {
  const t = useTranslations("perfectDayReview.filters");
  const allIds = storeOptions.map((s) => s.id);
  const picked = filters.stores.filter((id) => allIds.includes(id));
  const taskOptions = templates.map((template) => ({ value: template.id, label: template.name }));

  return (
    <div className="flex flex-wrap items-start gap-2">
      <PeriodFilter range={filters.range} onChange={(range) => filters.set({ range })} />
      {/* The component lists the picked stores as chips under its button; the flat row shows only the button. */}
      <div className="w-52 [&>div>:not(button)]:hidden">
        <StoreMultiSelect
          stores={storeOptions}
          value={picked.length > 0 ? picked : allIds}
          onChange={(ids) => filters.set({ stores: ids.length === allIds.length ? [] : ids })}
        />
      </div>
      <FilterMulti<number>
        label={t("tasks")}
        allLabel={t("allTasks")}
        options={taskOptions}
        value={filters.templates}
        onChange={(templateIds) => filters.set({ templates: templateIds })}
        selectAll
      />
      {filters.filtered && (
        <Button type="button" variant="ghost" size="sm" className="h-9" onClick={filters.clear}>
          {t("clear")}
        </Button>
      )}
      {asOf && (
        <span className="ms-auto self-center text-[11px] tabular-nums text-muted-foreground">
          {t(live ? "asOfLive" : "asOf", { time: clockTime(asOf) })}
        </span>
      )}
    </div>
  );
}
