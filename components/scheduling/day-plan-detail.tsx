"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "./delayed-tooltip";
import { FILL, HourDetail, TEXT } from "./day-plan-cell";
import {
  clockHour,
  compactMoney,
  gapText,
  shortHour,
  type DayPlan,
  type HourStatus,
  type PlanGap,
  type WeekPlan,
} from "@/lib/scheduling/day-plan";

/**
 * The full-screen view's "Day plan": one day, hour by hour, against a usual one.
 *
 *   verdict / gap chips ............................ legend
 *   slim bars: grey = who usually works, colour = your plan
 *   Usual / Plan / Sales, one column per bar
 *
 * Small on purpose: it sits above the schedule, which is the thing being worked
 * on. The day's totals are in the bar above it, so there is no footer here.
 *
 * A gap chip or a legend item lights the hours it is about and fades the rest
 * (hover to look, click to keep it lit); hovering an hour does the same for
 * that hour. Whatever is lit is reported up, so the grid can fade the shifts in
 * that day's column that aren't working then.
 */

type Status = Exclude<HourStatus, "closed">;
type Lens = { kind: "status"; status: Status } | { kind: "range"; from: number; to: number };

const STATUS_LABEL: Record<Status, string> = { short: "Short", ok: "OK", extra: "Extra" };

const people = (n: number) => (Math.round(n * 10) / 10).toString();

/** Hours shown across before the chart scrolls sideways. */
const MAX_VISIBLE_HOURS = 12;
/** The row labels and the scale stay put while the hours scroll under them. */
const STICKY_LABEL = "sticky start-0 z-10 bg-card";

const sameLens = (a: Lens | null, b: Lens | null) =>
  !!a &&
  !!b &&
  (a.kind === "status" && b.kind === "status"
    ? a.status === b.status
    : a.kind === "range" && b.kind === "range" && a.from === b.from && a.to === b.to);

const gapLens = (g: PlanGap): Lens => ({ kind: "range", from: g.from, to: g.to });

/** "10 AM" when its column has room, "10a" when it doesn't. The column is the size container. */
function HourLabel({ hour }: { hour: number }) {
  return (
    <>
      <span className="hidden @[2.25rem]:inline">{clockHour(hour)}</span>
      <span className="@[2.25rem]:hidden">{shortHour(hour)}</span>
    </>
  );
}

/** Columns of the day lit by a lens. A range runs from its first hour up to (not including) its end, past midnight too. */
function litColumns(day: DayPlan, lens: Lens | null): Set<number> | null {
  if (!lens) return null;
  const lit = new Set<number>();
  if (lens.kind === "status") {
    day.hours.forEach((h, i) => h.status === lens.status && lit.add(i));
    return lit;
  }
  const start = day.hours.findIndex((h) => h.hour === lens.from);
  if (start < 0) return lit;
  for (let i = start; i < day.hours.length && day.hours[i].hour !== lens.to; i++) lit.add(i);
  return lit;
}

/**
 * The day's own hours. The week model gives every day the week's range (on the
 * page the seven columns line up hour for hour), so a quiet day carries empty
 * hours that only other days use. Here one day is shown alone: drop the empty
 * hours at either end — no one usually on, nothing planned, no sales — and keep
 * everything in between, so a gap in the middle still shows.
 */
function ownHours(day: DayPlan): DayPlan {
  const active = (h: DayPlan["hours"][number]) =>
    h.planned > 0 || (h.usual ?? 0) >= 0.25 || (h.sales ?? 0) > 0;
  const first = day.hours.findIndex(active);
  if (first < 0) return day;
  let last = day.hours.length - 1;
  while (last > first && !active(day.hours[last])) last--;
  if (first === 0 && last === day.hours.length - 1) return day;
  return { ...day, hours: day.hours.slice(first, last + 1) };
}

export function DayPlanDetail({
  day: weekDay,
  plan,
  onFocusHours,
}: {
  day: DayPlan;
  plan: WeekPlan;
  /** The hours lit right now (hovered hour, chip or legend item), or null. */
  onFocusHours: (hours: number[] | null) => void;
}) {
  const day = useMemo(() => ownHours(weekDay), [weekDay]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverLens, setHoverLens] = useState<Lens | null>(null);
  const [pinned, setPinned] = useState<Lens | null>(null);

  // A kept gap that no longer exists (the plan changed under it) lets go.
  if (pinned?.kind === "range" && !day.gaps.some((g) => sameLens(gapLens(g), pinned))) setPinned(null);

  const started = day.state !== "not-started";
  const lens = hoverLens ?? pinned;
  const lit = litColumns(day, lens);
  const n = day.hours.length;

  // ── Report what is lit, so the grid can fade who isn't working then ──
  const focusHours =
    hoverIdx !== null
      ? [day.hours[hoverIdx].hour]
      : lit
        ? day.hours.filter((_, i) => lit.has(i)).map((h) => h.hour)
        : null;
  const focusKey = focusHours?.join(",") ?? "";
  const report = useRef(onFocusHours);
  report.current = onFocusHours;
  useEffect(() => {
    report.current(focusHours);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the hours themselves
  }, [focusKey]);
  useEffect(() => () => report.current(null), []);

  if (day.state === "no-history" || n === 0) {
    return (
      <div className="flex min-h-24 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        No history for this day yet, so there is nothing to compare the plan with.
      </div>
    );
  }

  const faded = (idx: number) => lit !== null && !lit.has(idx);
  // At most MAX_VISIBLE_HOURS hours fit across; a longer day scrolls sideways. Each hour
  // column is at least 1/12 of the visible width (100cqw of the scroller), so up to
  // 12 hours simply share the width and more overflow it.
  const columns = {
    gridTemplateColumns: `3rem repeat(${n}, minmax(calc((100cqw - 3rem) / ${MAX_VISIBLE_HOURS}), 1fr))`,
  };
  const column = (idx: number) =>
    cn(
      "transition-[background-color,opacity] duration-200 motion-reduce:transition-none",
      hoverIdx === idx && "bg-foreground/[0.06]",
      faded(idx) && "opacity-30",
    );

  // ── The verdict, in words ──
  let verdict: React.ReactNode;
  if (!started) {
    const peak = day.hours.reduce<(typeof day.hours)[number] | null>(
      (best, h) => (h.usual !== null && (!best || h.usual > (best.usual ?? 0)) ? h : best),
      null,
    );
    verdict = (
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Nothing planned yet</span>
        {peak?.usual && peak.usual >= 0.5
          ? ` · busiest at ${clockHour(peak.hour)}, usually ${people(peak.usual)} ${peak.usual === 1 ? "person" : "people"}`
          : ""}
      </p>
    );
  } else if (day.state === "matches") {
    verdict = (
      <p className={cn("flex items-center gap-1 text-sm font-medium", TEXT.ok)}>
        <Check className="h-4 w-4" aria-hidden />
        Matches a usual {day.name}
      </p>
    );
  } else {
    verdict = (
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Hours that differ from usual">
        {day.gaps.map((g) => {
          const l = gapLens(g);
          const isPinned = sameLens(pinned, l);
          return (
            <button
              key={`${g.kind}${g.from}`}
              type="button"
              aria-pressed={isPinned}
              onMouseEnter={() => setHoverLens(l)}
              onMouseLeave={() => setHoverLens(null)}
              onFocus={() => setHoverLens(l)}
              onBlur={() => setHoverLens(null)}
              onClick={() => setPinned((p) => (sameLens(p, l) ? null : l))}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                TEXT[g.kind],
                g.kind === "short" ? "bg-amber-500/10 ring-amber-500/25" : "bg-sky-500/10 ring-sky-500/25",
                isPinned && (g.kind === "short" ? "ring-2 ring-amber-500/70" : "ring-2 ring-sky-500/70"),
              )}
            >
              <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", FILL[g.kind])} />
              {gapText(g)}
            </button>
          );
        })}
      </div>
    );
  }

  // ── The legend: a status lights its hours. Only statuses the day has, and only once it has a plan. ──
  const present = (["short", "ok", "extra"] as const).filter((s) => day.hours.some((h) => h.status === s));
  const legend = (
    <div className="ms-auto flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] text-muted-foreground">
      {started &&
        present.map((s) => {
          const l: Lens = { kind: "status", status: s };
          const isPinned = sameLens(pinned, l);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={isPinned}
              onMouseEnter={() => setHoverLens(l)}
              onMouseLeave={() => setHoverLens(null)}
              onFocus={() => setHoverLens(l)}
              onBlur={() => setHoverLens(null)}
              onClick={() => setPinned((p) => (sameLens(p, l) ? null : l))}
              className={cn(
                "flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isPinned && "bg-muted text-foreground",
              )}
            >
              <span aria-hidden className={cn("h-2 w-2 rounded-sm", FILL[s])} />
              {STATUS_LABEL[s]}
            </button>
          );
        })}
      <span className="flex items-center gap-1 px-1.5 py-0.5">
        <span aria-hidden className="h-2 w-2 rounded-sm border-t-2 border-muted-foreground/50 bg-muted-foreground/15" />
        Usual
      </span>
      {!started && (
        <span className="flex items-center gap-1 px-1.5 py-0.5">
          <span aria-hidden className="h-2 w-2 rounded-sm bg-foreground/70" />
          Your plan
        </span>
      )}
    </div>
  );

  const pct = (v: number | null) => (v === null ? 0 : Math.min(100, (v / plan.scale) * 100));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {verdict}
        {legend}
      </div>

      {/* A size container: the hour labels shorten when the columns get narrow. */}
      <div className="@container overflow-x-auto overscroll-x-contain pb-1" onMouseLeave={() => setHoverIdx(null)}>
        {/* ── The bars ── */}
        <div className="grid" style={columns}>
          <div className={cn(STICKY_LABEL, "h-20 pe-2 text-end text-[10px] leading-none tabular-nums text-muted-foreground")}>
            <span className="absolute end-2 top-1">{plan.scale}</span>
            <span className="absolute bottom-0 end-2">0</span>
          </div>
          {day.hours.map((h, idx) => (
            <Tooltip key={h.hour}>
              <TooltipTrigger asChild>
                <div
                  onMouseEnter={() => setHoverIdx(idx)}
                  className={cn("relative h-20 cursor-default rounded-t-md border-b pt-1", column(idx))}
                >
                  {/* The bars, slim and centred in their hour */}
                  <div className="relative mx-auto h-full w-[min(2.25rem,70%)]">
                    {h.usual !== null && h.usual >= 0.05 && (
                      <div
                        className="absolute inset-x-0 bottom-0 rounded-t-[3px] border-t-2 border-muted-foreground/45 bg-muted-foreground/15 transition-[height] duration-300 ease-out motion-reduce:transition-none"
                        style={{ height: `${pct(h.usual)}%` }}
                      />
                    )}
                    {h.planned > 0 && (
                      <div
                        className={cn(
                          "absolute inset-x-[22%] bottom-0 rounded-t-[2px] transition-[height] duration-300 ease-out motion-reduce:transition-none",
                          started ? FILL[h.status] : "bg-foreground/70",
                        )}
                        style={{ height: `${Math.max(pct(h.planned), 4)}%` }}
                      />
                    )}
                  </div>
                </div>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                <HourDetail day={day} h={h} />
              </TooltipContent>
            </Tooltip>
          ))}
        </div>

        {/* ── The numbers, column for column under the bars ── */}
        <div className="text-[11px] tabular-nums">
          <div className="grid items-center" style={columns}>
            <span className={cn(STICKY_LABEL, "self-stretch")} />
            {day.hours.map((h, idx) => (
              <span
                key={h.hour}
                onMouseEnter={() => setHoverIdx(idx)}
                className={cn("@container truncate py-1 text-center font-medium text-muted-foreground", column(idx))}
              >
                <HourLabel hour={h.hour} />
              </span>
            ))}
          </div>
          {(
            [
              {
                label: "Usual",
                value: (h: DayPlan["hours"][number]) => (h.usual !== null ? people(h.usual) : "–"),
                tone: () => "text-foreground",
              },
              {
                label: "Plan",
                value: (h: DayPlan["hours"][number]) => people(h.planned),
                tone: (h: DayPlan["hours"][number]) =>
                  started ? cn("font-semibold", TEXT[h.status]) : "text-muted-foreground",
              },
              {
                label: "Sales",
                value: (h: DayPlan["hours"][number]) => (h.sales !== null ? compactMoney(h.sales) : "–"),
                tone: () => "text-muted-foreground",
              },
            ] as const
          ).map((row) => (
            <div key={row.label} className="grid items-center border-t border-border/60" style={columns}>
              <span className={cn(STICKY_LABEL, "self-stretch py-1 pe-2 text-end text-[10px] font-semibold uppercase tracking-wider text-muted-foreground")}>
                {row.label}
              </span>
              {day.hours.map((h, idx) => (
                <span
                  key={h.hour}
                  onMouseEnter={() => setHoverIdx(idx)}
                  className={cn("truncate py-1 text-center", row.tone(h), column(idx))}
                >
                  {row.value(h)}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
