"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, RotateCcw } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  DEFAULT_INSIGHT_SELECTION,
  isDefaultSelection,
  lastYearWeekOptions,
  recentWeekOptions,
  type InsightSelection,
  type LastYearOffset,
} from "@/lib/scheduling/insights";
import { formatIsoDate } from "@/lib/scheduling/week";

/**
 * Which weeks the usual numbers are averaged over.
 *
 * A compact trigger ("4 weeks", "5 weeks · 1 last year") beside the odd-days
 * switch, opening a popover with the last twelve complete weeks and last year's
 * matching week with the one either side of it. The choice is a set of offsets,
 * so it follows the week on screen. At least one week always stays ticked.
 * Last year's sales are shown beside the expected sales whatever is ticked
 * here; ticking a last-year week only decides whether it counts in the average.
 */

const range = (start: string, end: string, pattern: string) =>
  `${formatIsoDate(start, "MMM d")} – ${formatIsoDate(end, pattern)}`;

const toggle = <T,>(list: T[], value: T): T[] =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

function Row({
  checked,
  disabled,
  onChange,
  children,
  note,
}: {
  checked: boolean;
  /** The only week left ticked cannot be unticked. */
  disabled: boolean;
  onChange: () => void;
  children: string;
  note?: string;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs tabular-nums hover:bg-muted/60",
        disabled && "cursor-not-allowed",
      )}
    >
      <Checkbox
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        className="size-3.5 rounded-[4px]"
      />
      <span className={checked ? "text-foreground" : "text-muted-foreground"}>{children}</span>
      {note && (
        <span className="ms-auto rounded bg-muted px-1 py-px text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
          {note}
        </span>
      )}
    </label>
  );
}

export function InsightWeeksPicker({
  selection,
  onChange,
  weekStart,
  today,
}: {
  selection: InsightSelection;
  onChange: (next: InsightSelection) => void;
  /** The week on screen. */
  weekStart: string;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const recent = useMemo(() => recentWeekOptions(weekStart, today), [weekStart, today]);
  const lastYear = useMemo(() => lastYearWeekOptions(weekStart), [weekStart]);

  const total = selection.recent.length + selection.lastYear.length;
  const label =
    `${total} ${total === 1 ? "week" : "weeks"}` +
    (selection.lastYear.length > 0 ? ` · ${selection.lastYear.length} last year` : "");
  const lockedLast = total <= 1;

  const pickRecent = (offset: number) =>
    onChange({ ...selection, recent: toggle(selection.recent, offset).sort((a, b) => a - b) });
  const pickLastYear = (offset: LastYearOffset) =>
    onChange({ ...selection, lastYear: toggle(selection.lastYear, offset).sort((a, b) => a - b) });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Weeks in the averages: ${label}`}
          className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2.5 py-1 text-xs font-medium tabular-nums text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {label}
          <ChevronDown
            className={cn("h-3 w-3 text-muted-foreground transition-transform", open && "rotate-180")}
            aria-hidden
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-(--radix-popover-content-available-height) w-64 overflow-y-auto p-2"
      >
        <div className="flex items-center justify-between px-1.5 pb-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Recent weeks</p>
          <button
            type="button"
            disabled={isDefaultSelection(selection)}
            onClick={() => onChange(DEFAULT_INSIGHT_SELECTION)}
            className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:text-muted-foreground"
          >
            {isDefaultSelection(selection) ? (
              <Check className="h-3 w-3" aria-hidden />
            ) : (
              <RotateCcw className="h-3 w-3" aria-hidden />
            )}
            Last 4 weeks
          </button>
        </div>
        <div role="group" aria-label="Recent weeks">
          {recent.map((w) => {
            const checked = selection.recent.includes(w.offset);
            return (
              <Row
                key={w.start}
                checked={checked}
                disabled={checked && lockedLast}
                onChange={() => pickRecent(w.offset)}
              >
                {range(w.start, w.end, "MMM d")}
              </Row>
            );
          })}
        </div>

        <p className="mt-2 border-t px-1.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Last year
        </p>
        <div role="group" aria-label="Last year">
          {lastYear.map((w) => {
            const checked = selection.lastYear.includes(w.offset);
            return (
              <Row
                key={w.start}
                checked={checked}
                disabled={checked && lockedLast}
                onChange={() => pickLastYear(w.offset)}
                note={w.offset === 0 ? "same week" : undefined}
              >
                {range(w.start, w.end, "MMM d, yyyy")}
              </Row>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
