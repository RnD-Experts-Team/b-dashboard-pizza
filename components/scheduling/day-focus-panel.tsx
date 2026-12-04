"use client";

import type { MouseEvent, ReactNode } from "react";
import {
  AlertTriangle,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtFixed } from "@/lib/utils/number-display";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatIsoDate, formatIsoDateWithWeekday } from "@/lib/scheduling/week";
import { compactMoney, gapText, weeksSummary, type Basis, type WeekPlan } from "@/lib/scheduling/day-plan";
import type { ScheduleStats, WeekInfo } from "@/types/scheduling.types";
import { Collapse } from "./collapse";
import { TEXT } from "./day-plan-cell";
import { InsightDelta } from "./insight-delta";
import { FocusOddDays } from "./focus-odd-days";
import { DayPlanDetail } from "./day-plan-detail";
import { Segmented, type SegmentedOption } from "./segmented";
import { Tooltip, TooltipContent, TooltipTrigger } from "./delayed-tooltip";

/**
 * The full-screen view's one bar above the grid: which day is picked, that
 * day's numbers, the week's numbers — and, when opened, the day's chart under it.
 *
 *   ‹ [Tue, Dec 1] ›  │ $7.3k sales · 100h / 77h · Short 1 · 1–2a │ WEEK $57k … │ Show chart ⌄
 *
 * The day sits in the highlighted column header's own solid colour, so the pill
 * and the column read as the same thing. A muted part after a number is what it
 * is measured against ("/ 77h" is the usual); every number's tooltip says it in
 * words. A click anywhere on the bar (outside its own controls) opens or closes
 * the chart; the button does the same for the keyboard. It starts closed and
 * scrolls away with the page.
 */

/**
 * From `xl` (1280px) the day's hours and the weekday's odd days sit side by side
 * with a line between them. Narrower, there is no room for both, so they become
 * the tabs "Day plan | Odd days" and only the chosen one shows.
 */
export type DayDetailsTab = "plan" | "odd";
// 60 / 40: the odd days get more room than a side panel, without halving the hours.
const SIDE_BY_SIDE = "grid xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]";
/** A column: always shown side by side, only when its tab is chosen otherwise. Fades in as it appears. */
const sideColumn = (shown: boolean) =>
  cn("min-w-0 animate-in fade-in-0 duration-200 motion-reduce:animate-none xl:block", !shown && "hidden");
/** Column headings only side by side: narrower, the tabs name them. */
const COLUMN_HEADING = "mb-2.5 hidden text-[10px] font-semibold uppercase tracking-wider text-muted-foreground xl:block";

const BASIS_OPTIONS: readonly SegmentedOption<Basis>[] = [
  { value: "typical", label: "Left out" },
  { value: "avg", label: "Included" },
];

/** One number in the bar: the value, then what it is in small muted words. */
function Stat({ hint, children }: { hint?: ReactNode; children: ReactNode }) {
  const stat = (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap text-sm font-semibold tabular-nums">
      {children}
    </span>
  );
  if (!hint) return stat;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{stat}</TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-64 text-xs">
        {hint}
      </TooltipContent>
    </Tooltip>
  );
}

const Unit = ({ children }: { children: ReactNode }) => (
  <span className="text-xs font-normal text-muted-foreground">{children}</span>
);

const Dot = () => (
  <span aria-hidden className="text-muted-foreground/40">
    ·
  </span>
);

const Divider = () => <span aria-hidden className="hidden h-5 w-px bg-border sm:block" />;

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export interface DayFocusPanelProps {
  week: WeekInfo;
  dayIndex: number;
  todayIndex: number;
  onSelectDay: (dayIndex: number) => void;
  plan: WeekPlan | null;
  planLoading: boolean;
  planError: string | null;
  onPlanRetry: () => void;
  basis: Basis;
  onBasisChange: (basis: Basis) => void;
  /** Picker for which weeks are averaged, shown beside the odd-days switch. */
  weeksControl?: ReactNode;
  stats: ScheduleStats;
  /** The week is refetching after a save: the numbers are about to change. */
  weekIsSettling: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Which half shows when the screen is too narrow for both. */
  tab: DayDetailsTab;
  onTabChange: (tab: DayDetailsTab) => void;
  /** Hours lit in the day chart (hovered hour, gap, legend status), for the grid. */
  onFocusHours: (hours: number[] | null) => void;
}

export function DayFocusPanel({
  week,
  dayIndex,
  todayIndex,
  onSelectDay,
  plan,
  planLoading,
  planError,
  onPlanRetry,
  basis,
  onBasisChange,
  weeksControl,
  stats,
  weekIsSettling,
  open,
  onOpenChange,
  tab,
  onTabChange,
  onFocusHours,
}: DayFocusPanelProps) {
  const day = plan?.days[dayIndex] ?? null;
  const date = week.fullDates[dayIndex] ?? "";
  const isToday = todayIndex === dayIndex;
  const loading = !plan && planLoading;
  const failed = !plan && !planLoading;
  const oddCount = day && plan ? plan.keepInMind.filter((o) => o.weekday === day.weekday).length : 0;
  const laborPct =
    plan?.expectedSales && stats.totalHours > 0 ? (stats.laborCost / plan.expectedSales) * 100 : null;
  const status = basis === "typical" ? "left out of the usual numbers" : "counted in the usual numbers";

  // A click on the bar itself opens or closes the chart; its own controls keep their clicks.
  const onBarClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a, input, [data-bar-own]")) return;
    onOpenChange(!open);
  };

  // ── The day against a usual one, in a few words ──
  let verdict: ReactNode;
  if (loading) verdict = <Skeleton className="h-4 w-24" />;
  else if (failed)
    verdict = (
      <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
        <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden />
        History didn&apos;t load
        <button
          type="button"
          onClick={onPlanRetry}
          className="rounded font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Retry
        </button>
      </span>
    );
  else if (!day || day.state === "no-history") verdict = <Unit>No history for this day</Unit>;
  else if (day.state === "not-started") verdict = <Unit>Nothing planned yet</Unit>;
  else if (day.state === "matches")
    verdict = (
      <span className={cn("flex items-center gap-1 whitespace-nowrap text-sm font-semibold", TEXT.ok)}>
        <Check className="h-3.5 w-3.5" aria-hidden />
        Matches usual
      </span>
    );
  else {
    const [first, ...rest] = day.gaps;
    verdict = (
      <Stat
        hint={
          <div className="space-y-0.5">
            <p className="font-semibold">Against a usual {day.name}</p>
            {day.gaps.map((g) => (
              <p key={`${g.kind}${g.from}`} className="tabular-nums">
                {gapText(g)}
              </p>
            ))}
          </div>
        }
      >
        <span className={TEXT[first.kind]}>{gapText(first)}</span>
        {rest.length > 0 && <Unit>+{rest.length}</Unit>}
      </Stat>
    );
  }

  const tabs: readonly SegmentedOption<DayDetailsTab>[] = [
    { value: "plan", label: "Day plan", icon: <ChartColumn className="h-3 w-3" aria-hidden /> },
    {
      value: "odd",
      label: plan ? `Odd days (${plan.keepInMind.length})` : "Odd days",
      icon: <Sparkles className="h-3 w-3" aria-hidden />,
    },
  ];

  let body: ReactNode = null;
  if (!plan) {
    body = loading ? (
      <div className={SIDE_BY_SIDE}>
        <div className="space-y-3 xl:pe-5">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-44 w-full rounded-lg" />
        </div>
        <div className="hidden space-y-2 xl:block xl:border-s xl:ps-5">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      </div>
    ) : (
      <div className="flex items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
        <span className="flex-1">
          {planError ?? "The chosen weeks couldn't be loaded, so there is nothing to compare the plan with."}
        </span>
        <Button variant="outline" size="sm" onClick={onPlanRetry}>
          Try again
        </Button>
      </div>
    );
  } else if (day) {
    // The day's hours and that weekday's odd days, side by side with a line between.
    body = (
      <div className={SIDE_BY_SIDE}>
        <div className={cn(sideColumn(tab === "plan"), "xl:pe-5")}>
          <h3 className={COLUMN_HEADING}>Hour by hour</h3>
          <DayPlanDetail day={day} plan={plan} onFocusHours={onFocusHours} />
        </div>
        <div className={cn(sideColumn(tab === "odd"), "xl:border-s xl:ps-5")}>
          {plan.keepInMind.length > 0 ? (
            <FocusOddDays plan={plan} day={day} />
          ) : (
            <>
              <h3 className={COLUMN_HEADING}>Odd days</h3>
              <p className="text-sm text-muted-foreground">No odd days in the {weeksSummary(plan)} averaged.</p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <section aria-label="The selected day and the week" className="overflow-hidden rounded-xl border bg-card shadow-xs">
      {/* ── The bar ── */}
      <div
        onClick={onBarClick}
        className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 transition-colors hover:bg-muted/30"
      >
        {/* The day: the same solid colour as its highlighted column */}
        <div data-bar-own className="flex shrink-0 cursor-default items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-7"
            disabled={dayIndex <= 0}
            onClick={() => onSelectDay(dayIndex - 1)}
            aria-label="Previous day"
          >
            <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
          </Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                aria-live="polite"
                className="inline-flex h-8 min-w-32 items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-xs"
              >
                {formatIsoDate(date, "EEE, MMM d")}
                {isToday && (
                  <span className="rounded-sm bg-primary-foreground/15 px-1 text-[9px] font-bold uppercase leading-4 tracking-wider">
                    Today
                  </span>
                )}
              </span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-60 text-xs">
              The highlighted column. Click any day&apos;s header to switch, or use ← →.
            </TooltipContent>
          </Tooltip>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-7"
            disabled={dayIndex >= week.fullDates.length - 1}
            onClick={() => onSelectDay(dayIndex + 1)}
            aria-label="Next day"
          >
            <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
          </Button>
        </div>

        <Divider />

        {/* That day's numbers. Keyed by day, so a new day's numbers fade in. */}
        <div
          key={date}
          className="flex items-center gap-x-2 animate-in fade-in-0 duration-200 motion-reduce:animate-none"
        >
          {loading ? (
            <Skeleton className="h-4 w-16" />
          ) : (
            <Stat hint={`What a usual ${day?.name ?? "day"} sells`}>
              {day?.expectedSales != null ? compactMoney(day.expectedSales) : "—"}
              <Unit>sales</Unit>
            </Stat>
          )}
          {!loading && day?.lastYearSales != null && (
            <Stat
              hint={
                day.lastYearDate
                  ? `What ${formatIsoDate(day.lastYearDate, "EEE, MMM d, yyyy")} sold, a year ago`
                  : "What this day sold a year ago"
              }
            >
              <Unit>LY</Unit>
              {compactMoney(day.lastYearSales)}
              {day.expectedSales != null && <InsightDelta expected={day.expectedSales} lastYear={day.lastYearSales} />}
            </Stat>
          )}
          <Dot />
          {loading ? (
            <Skeleton className="h-4 w-16" />
          ) : (
            <Stat hint="Hours planned for this day / hours usually worked">
              {day ? `${fmtFixed(day.plannedHours, 0)}h` : "—"}
              {day?.usualHours != null && <Unit>/ {Math.round(day.usualHours)}h</Unit>}
            </Stat>
          )}
          <Dot />
          {verdict}
          {oddCount > 0 && day && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => {
                    onTabChange("odd");
                    onOpenChange(true);
                  }}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Sparkles className="h-3 w-3" aria-hidden />
                  {oddCount} odd
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-60 text-xs">
                {oddCount} of the {day.weeksInWindow || plan?.weeks.length || 0} chosen {day.name}s were odd. Click to see them.
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* The week's numbers. Its divider is its own start edge, so it travels with it
            when a narrow bar puts the week on a line of its own. */}
        <div
          className={cn(
            "flex items-center gap-x-2 border-s ps-3 transition-opacity",
            weekIsSettling && "opacity-60",
          )}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Week</span>
          {loading ? (
            <Skeleton className="h-4 w-14" />
          ) : (
            <Stat
              hint={
                plan?.busiest.length
                  ? `What a usual week sells · busiest ${plan.busiest.map((d) => d.name.slice(0, 3)).join(" · ")}`
                  : "What a usual week sells"
              }
            >
              {plan?.expectedSales != null ? compactMoney(plan.expectedSales) : "—"}
              <Unit>sales</Unit>
            </Stat>
          )}
          {!loading && plan?.lastYearSales != null && (
            <Stat hint="What the same week sold a year ago, and how the expected sales compare">
              <Unit>LY</Unit>
              {compactMoney(plan.lastYearSales)}
              {plan.lastYearComparable && (
                <InsightDelta expected={plan.lastYearComparable.expected} lastYear={plan.lastYearComparable.lastYear} />
              )}
            </Stat>
          )}
          <Dot />
          <Stat hint="Hours planned this week / hours usually worked">
            {fmtFixed(stats.totalHours, 0)}h
            {plan?.usualHours != null && <Unit>/ {Math.round(plan.usualHours)}h</Unit>}
          </Stat>
          <Dot />
          <Stat>
            {stats.totalShifts}
            <Unit>shifts</Unit>
          </Stat>
          <Dot />
          <Stat hint="People with at least one shift this week">
            {stats.activeEmployees}
            <Unit>staff</Unit>
          </Stat>
          <Dot />
          <Stat
            hint={
              laborPct !== null
                ? `Estimated labor: ${laborPct.toFixed(1)}% of expected sales${
                    plan?.usualLaborPct != null ? ` · usually ${(plan.usualLaborPct * 100).toFixed(1)}%` : ""
                  }`
                : "Estimated labor, at current pay rates"
            }
          >
            {money(stats.laborCost)}
            <Unit>labor{laborPct !== null ? ` · ${laborPct.toFixed(0)}%` : ""}</Unit>
          </Stat>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="ms-auto h-8 w-8"
              aria-expanded={open}
              aria-label={open ? "Hide the day's chart" : "Show the day's chart"}
              onClick={() => onOpenChange(!open)}
            >
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform duration-300 motion-reduce:transition-none",
                  open && "rotate-180",
                )}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            {open ? "Hide the day's chart" : "Show the day's chart"}
          </TooltipContent>
        </Tooltip>
      </div>

      {/* ── The chart, under the bar ── */}
      <Collapse open={open}>
        <div className="border-t">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-1 pt-3">
            {/* Narrower than xl the two halves are tabs; side by side they need none. */}
            <Segmented
              label="What to show for this day"
              value={tab}
              onChange={onTabChange}
              options={tabs}
              className="xl:hidden"
            />
            {date && (
              <h2 className="font-heading text-sm font-semibold">{formatIsoDateWithWeekday(date)}</h2>
            )}
            <div className="ms-auto flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {weeksControl}
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Odd days in the averages</span>
                <Segmented label="Odd days in the averages" value={basis} onChange={onBasisChange} options={BASIS_OPTIONS} />
                <Tooltip delayDuration={100}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="What are odd days?"
                      className="rounded text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      <Info className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" align="end" className="max-w-64 text-xs">
                    Odd days are dates that were far from a usual week. <b>Left out</b> keeps them out of the averages,
                    so one wild day does not skew your plan. <b>Included</b> counts every day.
                    <span className="mt-1 block font-semibold">Now: {status}.</span>
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>

          {/* Keyed by day, so a new day cross-fades instead of swapping. */}
          <div
            key={`${dayIndex}:${plan ? "plan" : loading ? "loading" : "error"}`}
            className="px-4 pb-4 pt-3 animate-in fade-in-0 duration-200 motion-reduce:animate-none"
          >
            {body}
          </div>
        </div>
      </Collapse>
    </section>
  );
}
