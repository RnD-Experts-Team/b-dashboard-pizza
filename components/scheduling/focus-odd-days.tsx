"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatIsoDate } from "@/lib/scheduling/week";
import { clockHour, isoDateLabel, type DayPlan, type OddDay, type WeekPlan } from "@/lib/scheduling/day-plan";
import { buildDayChart, buildOddCalendar, type DayBar, type DayMeasure } from "@/lib/scheduling/odd-days";
import { Tooltip, TooltipContent, TooltipTrigger } from "./delayed-tooltip";
import { KINDS, type CalendarLens, type Kind } from "./odd-days-kinds";
import { Segmented } from "./segmented";

/**
 * The full-screen view's odd days: the last four weeks as a calendar across the
 * whole section, the legend (Above usual / Below usual / Both / Normal - a lens
 * over the calendar, no counts) on the heading line. The selected day's weekday
 * is marked in the header in the selected-day colour.
 *
 * A date clicked in the calendar replaces it with that date's hours: its kind,
 * its story, sales per hour and people on the clock side by side, and the
 * whole-day figures. The arrow or Esc brings the calendar back.
 *
 * Built for this view only; the page's odd-days card keeps its own layout.
 */

const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const people = (n: number) => `${Math.round(n * 10) / 10}`;
const laborHours = (n: number) => `${Math.round(n)}h`;

const LENS_LABEL: Record<CalendarLens, string> = {
  spike: "Above usual",
  dip: "Below usual",
  mixed: "Both",
  normal: "Normal",
};

/** "busy day, …" without the "Tue Nov 10: " the summary starts with. */
function story(o: OddDay): string {
  const date = isoDateLabel(o.date);
  return o.text.startsWith(`${date}: `) ? o.text.slice(date.length + 2) : o.text;
}

/* ── A picked date: its findings and its hours ─────────────────────────── */

type SeriesKey = "sales" | "people";

/** "2.9×" above usual, "35%" of usual below it. */
const ratioText = (kind: "spike" | "dip", ratio: number) =>
  kind === "spike" ? `${(Math.round(ratio * 10) / 10).toString()}×` : `${Math.round(ratio * 100)}%`;

/**
 * One series of a picked date. Grey ghost = what that hour usually looks like
 * (darker top edge = the usual level), the coloured bar inside it = that date,
 * only at the hours that were odd. Odd hours carry a faint band and their
 * number above the bar; hours are labelled every two.
 */
function Bars({
  title,
  bars,
  max,
  format,
  note,
}: {
  /** Empty when tabs already name the series. */
  title: string;
  /** Said beside the title, e.g. "nothing odd". */
  note?: string | null;
  bars: DayBar[];
  max: number;
  format: (n: number) => string;
}) {
  const pct = (n: number | null) => (n === null ? 0 : Math.min(100, (n / max) * 100));
  return (
    <div className="min-w-0">
      {/* Always the same height, empty or not, so every tab's chart sits on the same baseline. */}
      <p className="mb-1 flex h-4 justify-between gap-2 text-[11px] leading-4">
        <span className="font-medium text-foreground">{title}</span>
        {note && <span className="text-muted-foreground">{note}</span>}
      </p>
      <div className="flex h-28 items-end gap-1">
        {bars.map((b) => {
          const isOdd = b.actual !== null && b.kind !== null;
          const ratio = isOdd && b.usual ? b.actual! / b.usual : null;
          return (
            <Tooltip key={b.hour}>
              <TooltipTrigger asChild>
                <div
                  className={cn(
                    "relative flex h-full min-w-0 flex-1 flex-col justify-end rounded-t-sm pt-4 transition-opacity duration-200 motion-reduce:transition-none",
                    isOdd && KINDS[b.kind!].soft,
                  )}
                >
                  {/* The odd hour's number, right above it */}
                  {isOdd && ratio !== null && (
                    <span
                      className={cn(
                        "absolute inset-x-0 top-0.5 text-center text-[10px] font-semibold leading-none tabular-nums",
                        KINDS[b.kind!].text,
                      )}
                    >
                      {ratioText(b.kind!, ratio)}
                    </span>
                  )}
                  <div className="relative h-full">
                    {b.usual !== null && b.usual > 0 && (
                      <div
                        className="absolute inset-x-0 bottom-0 rounded-t-[3px] border-t-2 border-muted-foreground/45 bg-muted-foreground/15"
                        style={{ height: `${pct(b.usual)}%` }}
                      />
                    )}
                    {isOdd && (
                      <div
                        className={cn("absolute inset-x-[18%] bottom-0 rounded-t-[2px]", KINDS[b.kind!].bar)}
                        style={{ height: `${Math.max(pct(b.actual), 3)}%` }}
                      />
                    )}
                  </div>
                </div>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                <p className="font-semibold">{clockHour(b.hour)}</p>
                {b.actual !== null ? (
                  <p>
                    <b>{format(b.actual)}</b>
                    {b.usual !== null && <> vs usually {format(b.usual)}</>}
                  </p>
                ) : b.usual !== null ? (
                  <p>usually {format(b.usual)}</p>
                ) : (
                  <p>no history</p>
                )}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      {/* Every other hour, so the odd ones can be read off the axis */}
      <div className="mt-1 flex gap-1 border-t pt-0.5 text-[9px] leading-none text-muted-foreground">
        {bars.map((b, i) => (
          <span key={b.hour} className="relative min-w-0 flex-1">
            {i % 2 === 0 && (
              <span className="absolute start-1/2 top-0 -translate-x-1/2 whitespace-nowrap rtl:translate-x-1/2">
                {clockHour(b.hour)}
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A whole-day figure in one line: "Day sales $9,800 vs $6,900 +42%". */
function Measure({ label, m, format }: { label: string; m: DayMeasure; format: (n: number) => string }) {
  const change = m.usual > 0 ? Math.round((m.value / m.usual - 1) * 100) : null;
  return (
    <p className="text-[11px] tabular-nums text-muted-foreground">
      {label} <b className="text-foreground">{format(m.value)}</b> vs {format(m.usual)}
      {change !== null && (
        <span className={cn("ms-1 font-semibold", KINDS[m.kind].text)}>
          {change > 0 ? "+" : ""}
          {change}%
        </span>
      )}
    </p>
  );
}

/* ── The section ────────────────────────────────────────────────────────── */

const LENS_KEYS: readonly CalendarLens[] = ["spike", "dip", "mixed", "normal"];

function LensMark({ lens }: { lens: CalendarLens }) {
  if (lens === "normal") return <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden />;
  const Icon = KINDS[lens].icon;
  return <Icon className={cn("h-3.5 w-3.5 shrink-0", KINDS[lens].text)} aria-hidden />;
}

export function FocusOddDays({ plan, day }: { plan: WeekPlan; day: DayPlan }) {
  const odd = plan.keepInMind;
  const calendar = useMemo(() => buildOddCalendar(plan, odd), [plan, odd]);

  // ── The legend: a lens over the calendar ──
  const [hovered, setHovered] = useState<CalendarLens | null>(null);
  const [pinned, setPinned] = useState<CalendarLens | null>(null);
  const lens = hovered ?? pinned;
  const dim = (own: CalendarLens) => lens !== null && lens !== own;

  // ── A picked date replaces the calendar with its hours ──
  const [picked, setPicked] = useState<string | null>(null);
  const pickedOdd = picked ? (odd.find((o) => o.date === picked) ?? null) : null;
  if (picked && !pickedOdd) setPicked(null);
  const chart = useMemo(() => (pickedOdd ? buildDayChart(plan, pickedOdd) : null), [plan, pickedOdd]);
  /** The chosen series tab; null = whichever was odd. */
  const [seriesTab, setSeriesTab] = useState<SeriesKey | null>(null);

  // Keep the keyboard where the eye is: onto the back arrow when a date opens,
  // and back onto that date's cell when the calendar returns.
  const cells = useRef(new Map<string, HTMLButtonElement>());
  const backRef = useRef<HTMLButtonElement>(null);
  const lastPicked = useRef<string | null>(null);
  useEffect(() => {
    if (picked) {
      lastPicked.current = picked;
      backRef.current?.focus({ preventScroll: true });
    } else if (lastPicked.current) {
      cells.current.get(lastPicked.current)?.focus({ preventScroll: true });
      lastPicked.current = null;
    }
  }, [picked]);

  const range = `${formatIsoDate(plan.window.start, "MMM d")} – ${formatIsoDate(plan.window.end, "MMM d")}`;

  // ── The picked date, across the whole section ──
  if (pickedOdd && chart) {
    const style = KINDS[pickedOdd.kind];
    const KindIcon = style.icon;
    // One series at a time, as tabs. It opens on the one that was odd (sales first).
    const series: { key: SeriesKey; label: string; bars: DayBar[]; max: number; format: (n: number) => string }[] = [
      chart.sales && { key: "sales" as const, label: "Sales per hour", bars: chart.sales, max: chart.salesMax, format: dollars },
      chart.people && {
        key: "people" as const,
        label: "People on the clock",
        bars: chart.people,
        max: chart.peopleMax,
        format: people,
      },
    ].filter((s): s is NonNullable<typeof s> => !!s);
    const isOdd = (s: (typeof series)[number]) => s.bars.some((b) => b.actual !== null);
    const preferred = series.find(isOdd)?.key ?? series[0]?.key ?? "sales";
    const current = series.find((s) => s.key === (seriesTab ?? preferred)) ?? series[0];
    return (
      <div
        key={pickedOdd.date}
        className="@container space-y-2.5 animate-in fade-in-0 duration-200 motion-reduce:animate-none"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            setPicked(null);
          }
        }}
      >
        {/* Which date, what kind, and the key for the bars */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button
            type="button"
            ref={backRef}
            onClick={() => setPicked(null)}
            aria-label="Back to the calendar"
            className="-ms-1 rounded p-0.5 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
          </button>
          <span className="text-sm font-semibold">{isoDateLabel(pickedOdd.date)}</span>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
              style.soft,
              style.text,
            )}
          >
            <KindIcon className="h-3 w-3" aria-hidden />
            {style.label}
          </span>
          <span className="ms-auto flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span aria-hidden className="h-2.5 w-2.5 rounded-sm border-t-2 border-muted-foreground/50 bg-muted-foreground/15" />
              Usual
            </span>
            <span className="flex items-center gap-1">
              {/* Green above usual, red below: a "both" day shows both halves */}
              <span
                aria-hidden
                className={cn(
                  "h-2.5 w-2.5 rounded-sm",
                  pickedOdd.kind === "mixed" ? "bg-linear-to-r from-emerald-500 from-50% to-red-500 to-50%" : style.bar,
                )}
              />
              This day
            </span>
          </span>
        </div>

        {/* The two series as tabs, one chart at a time */}
        {current && (
          <>
            {series.length > 1 && (
              <Segmented
                label="Which figures to show"
                value={current.key}
                onChange={setSeriesTab}
                options={series.map((s) => ({ value: s.key, label: s.label }))}
              />
            )}
            <div key={current.key} className="animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              <Bars
                title={series.length > 1 ? "" : current.label}
                note={isOdd(current) ? null : "nothing odd"}
                bars={current.bars}
                max={current.max}
                format={current.format}
              />
            </div>
          </>
        )}

        {(chart.daily || chart.labor) && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-0.5">
            {chart.daily && <Measure label="Day sales" m={chart.daily} format={dollars} />}
            {chart.labor && <Measure label="Labor hours" m={chart.labor} format={laborHours} />}
          </div>
        )}
      </div>
    );
  }

  // ── The calendar, across the whole section; the legend on the heading line ──
  return (
    <div className="@container animate-in fade-in-0 duration-200 motion-reduce:animate-none">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Odd days
          <span className="ms-1.5 font-medium normal-case tracking-normal">{range}</span>
        </h3>
        <div role="group" aria-label="Light up days by kind" className="flex flex-wrap items-center gap-x-0.5 gap-y-0.5">
          {LENS_KEYS.map((key) => {
            const on = pinned === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                // A finger resting on the screen is not hovering, and would leave the lens stuck.
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") setHovered(key);
                }}
                onPointerLeave={() => setHovered(null)}
                onFocus={() => setHovered(key)}
                onBlur={() => setHovered(null)}
                onClick={() => setPinned(on ? null : key)}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  on && "bg-muted font-medium text-foreground",
                )}
              >
                <LensMark lens={key} />
                {LENS_LABEL[key]}
              </button>
            );
          })}
        </div>
      </div>

      {/* As wide as the section allows, up to 34rem: wider and the cells stretch into flat bars. */}
      <div className="max-w-[34rem] space-y-1">
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {calendar.columns.map((c) => (
            <span key={c.weekday} className="flex justify-center">
              <span
                className={cn(
                  "rounded-sm px-1.5",
                  c.weekday === day.weekday && "bg-primary text-primary-foreground",
                )}
              >
                {c.name.slice(0, 3)}
              </span>
            </span>
          ))}
        </div>
        <div role="group" aria-label="Odd days in the last four weeks" className="grid grid-cols-7 gap-1">
          {calendar.cells.flatMap((row, r) =>
            row.map((cell, c) => {
              if (!cell) return <div key={`${r}-${c}`} aria-hidden />;
              const base =
                "relative flex h-9 min-w-0 items-start justify-center rounded-md pt-1 text-xs font-medium @[30rem]:h-11 @[30rem]:pt-1.5 tabular-nums transition-[opacity,box-shadow,background-color] duration-200 motion-reduce:transition-none @[36rem]:text-sm";
              const month = cell.month && (
                <span className="text-[8px] font-semibold uppercase text-muted-foreground @[36rem]:text-[9px]">
                  {cell.month}
                </span>
              );
              if (!cell.odd) {
                return (
                  <div
                    key={cell.date}
                    aria-hidden
                    className={cn(base, "border border-transparent text-muted-foreground/60", dim("normal") && "opacity-30")}
                  >
                    <span className="flex items-center gap-1">
                      {month}
                      {cell.day}
                    </span>
                  </div>
                );
              }
              const kind: Kind = cell.odd.kind;
              const style = KINDS[kind];
              const Icon = style.icon;
              return (
                <Tooltip key={cell.date}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      ref={(el) => {
                        if (el) cells.current.set(cell.date, el);
                        else cells.current.delete(cell.date);
                      }}
                      onClick={() => {
                        setSeriesTab(null);
                        setPicked(cell.date);
                      }}
                      aria-label={cell.odd.text}
                      className={cn(
                        base,
                        "cursor-pointer border bg-card text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        dim(kind) && "opacity-30",
                      )}
                    >
                      <span className="flex items-center gap-1">
                        <Icon className={cn("h-3 w-3 shrink-0", style.text)} aria-hidden />
                        {month}
                        {cell.day}
                      </span>
                      <span aria-hidden className="absolute inset-x-2 bottom-1 h-[3px] rounded-full bg-border">
                        <span
                          className={cn("block h-full rounded-full", style.bar)}
                          style={{ width: `${(cell.share ?? 1) * 100}%` }}
                        />
                      </span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-64 text-xs">
                    {cell.odd.text}
                  </TooltipContent>
                </Tooltip>
              );
            }),
          )}
        </div>
      </div>
    </div>
  );
}
