"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BAR_SEGMENTS, barCounts, HISTORY_ROW_LIMIT, type DayGroup, type DayStats } from "@/lib/perfect-day/history";
import { cn } from "@/lib/utils";
import type { TaskCategory } from "@/types/perfect-day.types";
import { HistoryRow } from "./history-row";
import { SEGMENT_CLASS } from "./segments";
import { useDayFormat } from "./use-day-format";
import { TONES, type Tone } from "@/lib/perfect-day/palette";

/** The element id the summary's day columns jump to. */
export const dayAnchor = (date: string): string => `history-day-${date}`;

/** A thin bar under the header: how the day's tasks went, in the colours of the summary. */
function DayBar({ day }: { day: DayGroup }) {
  const segments = barCounts(day.stats.counts);
  return (
    <div aria-hidden="true" className="flex h-1 gap-px overflow-hidden rounded-full bg-border/60">
      {BAR_SEGMENTS.filter((segment) => segments[segment] > 0).map((segment) => (
        <span key={segment} className={SEGMENT_CLASS[segment]} style={{ flexGrow: segments[segment], flexBasis: 0 }} />
      ))}
    </div>
  );
}

interface DayCardProps {
  day: DayGroup;
  selectedId: number | null;
  /** The day the summary just jumped to: it lights up for a moment. */
  flash: boolean;
  areaName: (category: TaskCategory) => string;
  onSelect: (id: number) => void;
}

/**
 * One day as a framed card with a sticky header (weekday and date, "18 of 26 done · 3 late · 1 missed",
 * a thin bar), hairlines between rows, HISTORY_ROW_LIMIT rows then "Show all N". The open task is never hidden.
 */
/** How the day went, as the card's V1 tone: rose with a miss, amber with a late task, emerald when all ran on time, quiet otherwise. */
function dayTone(stats: DayStats): Tone {
  const checks: Array<[Tone, boolean]> = [
    ["late", stats.missed > 0 || stats.counts.overdue > 0],
    ["due", stats.late > 0],
    ["done", stats.total > 0 && stats.done === stats.total],
  ];
  return checks.find(([, applies]) => applies)?.[0] ?? "quiet";
}

export function DayCard({ day, selectedId, flash, areaName, onSelect }: DayCardProps) {
  const t = useTranslations("perfectDay.history.day");
  const tList = useTranslations("perfectDay");
  const format = useDayFormat();
  const [showAll, setShowAll] = useState(false);
  const { stats, items } = day;
  const selectedIndex = items.findIndex((item) => item.task.id === selectedId);
  const expanded = showAll || selectedIndex >= HISTORY_ROW_LIMIT;
  const shown = expanded ? items : items.slice(0, HISTORY_ROW_LIMIT);
  const cut = items.length > HISTORY_ROW_LIMIT;
  const parts = [
    { key: "late", count: stats.late, className: stats.counts.overdue > 0 ? TONES.late.text : TONES.due.text },
    { key: "missed", count: stats.missed, className: TONES.late.text },
    { key: "skipped", count: stats.skipped, className: "" },
  ].filter((part) => part.count > 0);
  const tone = TONES[dayTone(stats)];
  return (
    <section
      id={dayAnchor(day.date)}
      aria-label={`${format.weekday(day.date)} ${format.monthDay(day.date)}`}
      className={cn("scroll-mt-2 overflow-clip rounded-xl border border-s-2 bg-card transition-shadow duration-700", tone.accent, flash ? "border-foreground/40 shadow-md" : tone.frame)}
    >
      {/* bg-card under the wash: the sticky header must stay opaque over the rows beneath it. */}
      <header className="sticky top-0 z-10 border-b border-border bg-card">
        <div className={cn("space-y-1.5 px-3 py-1.5", tone.wash)}>
        <div className="flex items-baseline gap-x-2">
          <h3 className="shrink-0 text-xs font-semibold">
            {format.weekday(day.date)} <span className="font-normal text-muted-foreground">{format.monthDay(day.date)}</span>
          </h3>
          <p className="ms-auto min-w-0 truncate text-end text-[11px] tabular-nums text-muted-foreground">
            {t("done", { done: stats.done, total: stats.total })}
            {parts.map((part) => (
              <span key={part.key} className={part.className}>
                {" · "}
                {t(part.key, { count: part.count })}
              </span>
            ))}
          </p>
        </div>
          <DayBar day={day} />
        </div>
      </header>
      <ul className="divide-y divide-border/60">
        {shown.map((item) => (
          <li key={item.task.id}>
            <HistoryRow item={item} areaName={areaName(item.task.template.category)} selected={item.task.id === selectedId} onSelect={() => onSelect(item.task.id)} />
          </li>
        ))}
      </ul>
      {cut && (
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          className="block w-full border-t border-border/60 py-2 pe-3 ps-15 text-start text-[11.5px] text-muted-foreground transition-colors hover:text-foreground"
        >
          {expanded ? tList("showLess") : tList("showAll", { count: items.length })}
        </button>
      )}
    </section>
  );
}
