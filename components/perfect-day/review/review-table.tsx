"use client";

import { useState } from "react";
import { ChevronDown, CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CATEGORY_ICON } from "@/lib/perfect-day/icons";
import { onTimePercent, SLIP_CHIP_LIMIT, splitRows, sumCounts, type ReviewRow } from "@/lib/perfect-day/review";
import { cn } from "@/lib/utils";
import { AreaTile } from "../area-tile";
import { GRID_NO_DAYS, GRID_WITH_DAYS, REVIEW_ENTER, TONE_TEXT, TONE_WASH, useSinceText } from "./kit";
import { DayMarks, OutcomeBar } from "./marks";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The review table: one row per store (or task, or person) that has         */
/*  something to review, worst first, in a card with a sticky header and its  */
/*  own scroll. The rest fold into one emerald "on track" line that expands   */
/*  to their rows. Counts are coloured only above 0; zero is a faint dot.     */
/* ────────────────────────────────────────────────────────────────────────── */

const SIX_ROWS = ["a", "b", "c", "d", "e", "f"] as const;
const FAINT = "text-muted-foreground/40";
const ROW = "w-full items-center border-b border-border/60 px-4 py-2.5 text-start text-xs transition-colors hover:bg-muted/40";

export type TableUnit = "stores" | "tasks" | "people";

/** A dot where a count is 0: the eye goes to the numbers that are there. */
const Zero = () => (
  <span aria-hidden="true" className={cn("text-end", FAINT)}>
    ·
  </span>
);

function OverdueCell({ row, today }: { row: ReviewRow; today: string }) {
  const t = useTranslations("perfectDayReview");
  const since = useSinceText();
  const n = row.counts.overdue;
  if (n === 0) return <Zero />;
  return (
    <span className="text-end tabular-nums">
      <span className="sr-only">{t("table.overdue")} </span>
      <span className={cn("block text-sm font-semibold", TONE_TEXT.bad)}>{n}</span>
      {row.oldestOverdueAt && (
        <small className="block text-[10.5px] text-muted-foreground">{since(row.oldestOverdueAt, today)}</small>
      )}
    </span>
  );
}

function LateCell({ row }: { row: ReviewRow }) {
  const t = useTranslations("perfectDayReview");
  const n = row.counts.late_done;
  if (n === 0) return <Zero />;
  return (
    <span className={cn("text-end text-sm font-semibold tabular-nums", TONE_TEXT.warn)}>
      <span className="sr-only">{t("table.late")} </span>
      {n}
    </span>
  );
}

/** "1 waiting", "1 skipped", "1 rejected", one per line. */
function OtherCell({ row }: { row: ReviewRow }) {
  const t = useTranslations("perfectDayReview.row");
  const { waiting, skipped, rejected } = row.counts;
  const lines = [
    waiting > 0 ? t("otherWaiting", { n: waiting }) : null,
    skipped > 0 ? t("otherSkipped", { n: skipped }) : null,
    rejected > 0 ? t("otherRejected", { n: rejected }) : null,
  ].filter((line): line is string => line !== null);
  if (lines.length === 0) return <Zero />;
  return (
    <span className="flex flex-col text-[11px] leading-snug text-muted-foreground">
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  );
}

/** Seven marks and "behind 5 of 7"; a first slip is only said, not counted. */
function DaysCell({ row }: { row: ReviewRow }) {
  const t = useTranslations("perfectDayReview.row");
  if (!row.days) return null;
  const words = row.behind > 1 ? t("behind", { n: row.behind, total: row.days.length }) : t("firstSlip");
  return (
    <span className="flex flex-col gap-1">
      <DayMarks marks={row.days} />
      {row.behind > 0 && <small className="text-[10.5px] text-muted-foreground">{words}</small>}
    </span>
  );
}

/** The top slips as chips, with a "+N" for the rest. People show the stores they worked instead. */
function ChipsCell({ row }: { row: ReviewRow }) {
  const t = useTranslations("perfectDayReview.row");
  if (row.note !== null) return <span className="truncate text-[11px] text-muted-foreground">{row.note}</span>;
  const shown = row.chips.slice(0, SLIP_CHIP_LIMIT);
  const rest = row.chips.length - shown.length;
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((chip) => (
        <span key={chip.key} className="inline-flex h-5 max-w-full items-center gap-1 rounded-[5px] bg-muted px-1.5 text-[10.5px]">
          <span className="truncate">{chip.label}</span>
          <b className={cn("font-semibold tabular-nums", TONE_TEXT[chip.tone])}>{chip.n}</b>
        </span>
      ))}
      {rest > 0 && <span className="inline-flex h-5 items-center rounded-[5px] px-1 text-[10.5px] text-muted-foreground">{t("moreChips", { n: rest })}</span>}
    </span>
  );
}

interface TableRowProps {
  row: ReviewRow;
  today: string;
  showDays: boolean;
  onOpen: (row: ReviewRow) => void;
}

function TableRow({ row, today, showDays, onOpen }: TableRowProps) {
  const t = useTranslations("perfectDayReview.row");
  const Icon = row.category ? CATEGORY_ICON[row.category] : null;
  const percent = onTimePercent(row.counts);
  const done = row.counts.on_time + row.counts.late_done;
  const doneText = percent === null ? t("doneOfNoRate", { done, total: row.counts.total }) : t("doneOf", { done, total: row.counts.total, percent });
  return (
    <button type="button" onClick={() => onOpen(row)} className={cn(ROW, "grid", showDays ? GRID_WITH_DAYS : GRID_NO_DAYS)}>
      <span className="flex min-w-0 items-center gap-2">
        {Icon && row.category && <AreaTile area={row.category} icon={Icon} />}
        <span className="min-w-0">
          <b className="block truncate text-[12.5px] font-semibold tabular-nums">{row.title}</b>
          {row.subtitle && <span className="block truncate text-[11px] text-muted-foreground">{row.subtitle}</span>}
        </span>
      </span>
      <span className="min-w-0">
        <OutcomeBar counts={row.counts} tall />
        <small className="mt-1 block text-[10.5px] tabular-nums text-muted-foreground">{doneText}</small>
      </span>
      <OverdueCell row={row} today={today} />
      <LateCell row={row} />
      <OtherCell row={row} />
      {showDays && <DaysCell row={row} />}
      <ChipsCell row={row} />
    </button>
  );
}

interface ReviewTableProps {
  rows: ReviewRow[];
  unit: TableUnit;
  /** Header of the first column ("Store", "Task", "Person"). */
  firstHeader: string;
  /** Header of the bar column: the period ("Today"). */
  rangeHeader: string;
  /** Header of the last column ("What slips", "Where it slips", "Stores"). */
  lastHeader: string;
  /** Marks of the last seven days (not for People). */
  showDays: boolean;
  /** The calendar day of the server clock: "since" names a day only when it is not this one. */
  today: string;
  ariaLabel: string;
  onOpen: (row: ReviewRow) => void;
}

export function ReviewTable({ rows, unit, firstHeader, rangeHeader, lastHeader, showDays, today, ariaLabel, onOpen }: ReviewTableProps) {
  const t = useTranslations("perfectDayReview");
  const [showOnTrack, setShowOnTrack] = useState(false);
  const { look, onTrack } = splitRows(rows);
  const grid = showDays ? GRID_WITH_DAYS : GRID_NO_DAYS;

  return (
    <section aria-label={ariaLabel} className={cn("max-h-[640px] overflow-auto rounded-xl border bg-card", REVIEW_ENTER)}>
      <div className={showDays ? "min-w-[920px]" : "min-w-[780px]"}>
        <div className={cn(grid, "sticky top-0 z-10 items-center border-b bg-card px-4 py-2 text-[11px] text-muted-foreground")}>
          <span>{firstHeader}</span>
          <span>{rangeHeader}</span>
          <span className="text-end">{t("table.overdue")}</span>
          <span className="text-end">{t("table.late")}</span>
          <span>{t("table.other")}</span>
          {showDays && <span>{t("table.days")}</span>}
          <span>{lastHeader}</span>
        </div>
        {look.map((row) => (
          <TableRow key={row.id} row={row} today={today} showDays={showDays} onOpen={onOpen} />
        ))}
        {onTrack.length > 0 && (
          <>
            <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/60 px-4 py-2.5 text-xs text-muted-foreground", TONE_WASH.good)}>
              <CircleCheck className={cn("size-4 shrink-0", TONE_TEXT.good)} aria-hidden="true" />
              <span>
                <b className={cn("font-semibold", TONE_TEXT.good)}>{t(`onTrack.${unit}`, { n: onTrack.length })}</b>
                {" · "}
                {t("onTrack.detail", { n: sumCounts(onTrack.map((r) => r.counts)).on_time })}
              </span>
              <Button type="button" size="sm" variant="outline" className="ms-auto h-7 gap-1 text-xs" aria-expanded={showOnTrack} onClick={() => setShowOnTrack((v) => !v)}>
                {t(showOnTrack ? "onTrack.hide" : "onTrack.show")}
                <ChevronDown className={cn("size-3 transition-transform", showOnTrack && "rotate-180")} aria-hidden="true" />
              </Button>
            </div>
            {showOnTrack && onTrack.map((row) => <TableRow key={row.id} row={row} today={today} showDays={showDays} onOpen={onOpen} />)}
          </>
        )}
      </div>
    </section>
  );
}

/** The table's shape while the first answer loads: a header and rows with a bar, a count and chips. */
export function ReviewTableSkeleton({ showDays = true }: { showDays?: boolean }) {
  const grid = showDays ? GRID_WITH_DAYS : GRID_NO_DAYS;
  return (
    <section aria-busy="true" className="overflow-hidden rounded-xl border bg-card">
      <div className="min-w-[780px]">
        <div className={cn(grid, "items-center border-b px-4 py-2")}>
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-3 w-14" />
          <Skeleton className="ms-auto h-3 w-10" />
          <Skeleton className="ms-auto h-3 w-8" />
          <Skeleton className="h-3 w-10" />
          {showDays && <Skeleton className="h-3 w-16" />}
          <Skeleton className="h-3 w-16" />
        </div>
        {SIX_ROWS.map((key) => (
          <div key={key} className={cn(grid, "items-center border-b border-border/60 px-4 py-3")}>
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-2 w-full rounded-full" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="ms-auto h-5 w-8" />
            <Skeleton className="ms-auto h-5 w-6" />
            <Skeleton className="h-3 w-14" />
            {showDays && <Skeleton className="h-3 w-24" />}
            <div className="flex gap-1">
              <Skeleton className="h-5 w-16 rounded-[5px]" />
              <Skeleton className="h-5 w-12 rounded-[5px]" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
