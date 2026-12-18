"use client";

import { useEffect, useMemo, useRef } from "react";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BAR_SEGMENTS,
  barCounts,
  countOutcomes,
  statsOfCounts,
  summaryMetrics,
  type BarSegment,
  type HistoryItem,
  type Metric,
  type DateRange,
  type MetricKey,
  type OutcomeCounts,
} from "@/lib/perfect-day/history";
import { cn } from "@/lib/utils";
import { SEGMENT_CLASS, TONE_TEXT } from "./segments";
import { useDayFormat } from "./use-day-format";
import { TONES, type Tone } from "@/lib/perfect-day/palette";

const PERCENT = 100;
const NO_VALUE = "–";

/** The segment whose colour marks each tile. */
const TILE_DOT: Record<MetricKey, BarSegment> = { onTime: "onTime", doneLate: "doneLate", missed: "missed", skipped: "skipped" };
/** Each tile's soft V1 wash, in its segment's colour. */
const TILE_TONE: Record<MetricKey, Tone> = { onTime: "done", doneLate: "due", missed: "late", skipped: "quiet" };

type Direction = "up" | "down" | "flat";
const DELTA_ICON: Record<Direction, LucideIcon> = { up: ArrowUp, down: ArrowDown, flat: Minus };

function directionOf(diff: number): Direction {
  if (diff > 0) return "up";
  if (diff < 0) return "down";
  return "flat";
}

function Tile({ metric, loading }: { metric: Metric; loading: boolean }) {
  const t = useTranslations("perfectDay.history.summary");
  const percent = metric.key === "onTime";
  const format = (value: number | null): string => {
    if (value === null) return NO_VALUE;
    return percent ? `${value}%` : String(value);
  };
  const { delta } = metric;
  const Icon = delta ? DELTA_ICON[directionOf(delta.diff)] : null;
  const size = Math.abs(delta?.diff ?? 0);
  const deltaWords = percent ? t("points", { n: size }) : String(size);
  return (
    <div className={cn("min-w-0 space-y-0.5 px-3 py-2.5", TONES[TILE_TONE[metric.key]].wash)}>
      <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", SEGMENT_CLASS[TILE_DOT[metric.key]])} />
        <span className="truncate">{t(`tiles.${metric.key}`)}</span>
      </p>
      <p className="flex items-baseline gap-1.5 whitespace-nowrap">
        <span className="text-xl font-semibold leading-tight tabular-nums">{format(metric.value)}</span>
        {metric.of && metric.of.total > 0 && (
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {metric.of.count}/{metric.of.total}
          </span>
        )}
      </p>
      {loading ? (
        <>
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-10" />
        </>
      ) : (
        <>
          <p className={cn("flex h-3.5 items-center gap-0.5 text-[11px] font-medium tabular-nums", delta ? TONE_TEXT[delta.tone] : "text-muted-foreground")}>
            {Icon && <Icon className="size-3 shrink-0" aria-hidden="true" />}
            {delta ? deltaWords : NO_VALUE}
          </p>
          <p className="h-3.5 truncate text-[10px] tabular-nums text-muted-foreground">{metric.previous === null ? t("noBefore") : t("was", { value: format(metric.previous) })}</p>
        </>
      )}
    </div>
  );
}

interface DayColumnProps {
  date: string;
  counts: OutcomeCounts;
  /** The busiest day of the range: the tallest bar. */
  peak: number;
  enabled: boolean;
  onJump: (date: string) => void;
}

/** One day: a stacked bar (its height says how many tasks, its colours how they went) and the date under it. */
function DayColumn({ date, counts, peak, enabled, onJump }: DayColumnProps) {
  const t = useTranslations("perfectDay.history.summary");
  const format = useDayFormat();
  const { total, done } = statsOfCounts(counts);
  const segments = barCounts(counts);
  const height = total === 0 ? 0 : Math.max(1, Math.round((total / peak) * PERCENT));
  return (
    <button
      type="button"
      role="listitem"
      disabled={!enabled}
      onClick={() => onJump(date)}
      aria-label={t("dayLabel", { date: `${format.weekday(date)} ${format.monthDay(date)}`, done, total })}
      className="group flex min-w-7 flex-1 flex-col items-center gap-1 rounded-md px-0.5 py-1 transition-colors enabled:hover:bg-muted/60 disabled:cursor-default"
    >
      <span className="flex h-10 w-full items-end justify-center">
        {total === 0 ? (
          <span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-muted" />
        ) : (
          <span aria-hidden="true" className="flex min-h-1 w-4 flex-col-reverse overflow-hidden rounded-sm" style={{ height: `${height}%` }}>
            {BAR_SEGMENTS.filter((segment) => segments[segment] > 0).map((segment) => (
              <span key={segment} className={cn("min-h-px", SEGMENT_CLASS[segment])} style={{ flexGrow: segments[segment], flexBasis: 0 }} />
            ))}
          </span>
        )}
      </span>
      <span className="text-center leading-none">
        <span className="block text-[9px] text-muted-foreground">{format.weekdayShort(date)}</span>
        <span className={cn("mt-0.5 block text-[10px] tabular-nums", total === 0 ? "text-muted-foreground/60" : "font-medium")}>{format.dayNumber(date)}</span>
      </span>
    </button>
  );
}

interface SummaryProps {
  /** Every task of the range. */
  items: readonly HistoryItem[];
  /** The chosen days, and the same number of days right before them. */
  range: DateRange;
  before: DateRange;
  /** Each day of the range, oldest first. */
  days: readonly string[];
  /** The range right before, of equal length; null while it loads or when it failed. */
  previous: OutcomeCounts | null;
  previousLoading: boolean;
  /** Days that have a card in the list now: only those can be jumped to. */
  jumpable: ReadonlySet<string>;
  onJump: (date: string) => void;
}

/** The range at a glance: four figures against the range before, and one stacked bar per day. */
export function HistorySummary({ items, range, before, days, previous, previousLoading, jumpable, onJump }: SummaryProps) {
  const t = useTranslations("perfectDay.history.summary");
  const format = useDayFormat();
  const spanText = ({ from, to }: DateRange): string => (from === to ? format.monthDay(from) : t("range", { from: format.monthDay(from), to: format.monthDay(to) }));
  const metrics = useMemo(() => summaryMetrics(countOutcomes(items), previous), [items, previous]);
  const perDay = useMemo(() => days.map((date) => ({ date, counts: countOutcomes(items.filter((item) => item.task.business_date === date)) })), [items, days]);
  // A long range opens on its newest days.
  const columns = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = columns.current;
    if (!el) return;
    const toEnd = getComputedStyle(el).direction === "rtl" ? -el.scrollWidth : el.scrollWidth;
    el.scrollTo({ left: toEnd });
  }, [days]);
  const peak = Math.max(1, ...perDay.map(({ counts }) => statsOfCounts(counts).total));
  return (
    <section aria-label={t("title")} className="overflow-clip rounded-xl border border-border bg-card">
      <p className="flex flex-wrap items-baseline gap-x-2 border-b border-border px-3 py-1.5 text-[11px] tabular-nums">
        <span className="font-medium">{spanText(range)}</span>
        <span className="text-muted-foreground">{t("versus", { range: spanText(before) })}</span>
      </p>
      <div className="grid grid-cols-4 divide-x divide-border">
        {metrics.map((metric) => (
          <Tile key={metric.key} metric={metric} loading={previousLoading} />
        ))}
      </div>
      <div className="space-y-1 border-t border-border px-2.5 pb-2 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-0.5">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t("byDay")}</h3>
          <ul className="flex flex-wrap items-center gap-x-2.5 text-[10px] text-muted-foreground">
            {BAR_SEGMENTS.map((segment) => (
              <li key={segment} className="flex items-center gap-1">
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", SEGMENT_CLASS[segment])} />
                {t(`legend.${segment}`)}
              </li>
            ))}
          </ul>
        </div>
        <div ref={columns} role="list" className="flex gap-0.5 overflow-x-auto">
          {perDay.map(({ date, counts }) => (
            <DayColumn key={date} date={date} counts={counts} peak={peak} enabled={jumpable.has(date)} onJump={onJump} />
          ))}
        </div>
      </div>
    </section>
  );
}
