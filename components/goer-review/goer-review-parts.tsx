"use client";

import type { ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import type { GoerPastReview } from "@/types/goer-review.types";

/* ──────────────────────────────────────────────────────────────────────────
 *  Parts shared by the GOER review card of Dashboard V1, the one of Business
 *  Reports and the full review dialog, so a review reads the same everywhere.
 * ────────────────────────────────────────────────────────────────────────── */

export const GOER_GOOD = "text-emerald-600 dark:text-emerald-400";
export const GOER_BAD = "text-red-600 dark:text-red-400";
const FAIR = "text-amber-600 dark:text-amber-400";

/** "68.92%", "70%". */
export const fmtScore = (n: number | null): string => (n === null ? "—" : `${Number(n.toFixed(2))}%`);

/** Reviews are weeks to years apart, so the year is always shown: "Sep 24, 2026". */
export const fmtReviewDate = (iso: string): string => format(parseISO(iso.slice(0, 10)), "MMM d, yyyy");

export const ratingTone = (rating: string): string => (rating === "FAIL" ? GOER_BAD : GOER_GOOD);
const ratingBar = (rating: string): string => (rating === "FAIL" ? "bg-red-500/70" : "bg-emerald-500/70");

const CATEGORY_GOOD = 80;
const CATEGORY_FAIR = 60;

export function categoryTone(score: number | null): string {
  if (score === null) return "text-muted-foreground";
  if (score >= CATEGORY_GOOD) return GOER_GOOD;
  return score >= CATEGORY_FAIR ? FAIR : GOER_BAD;
}

/** The same three levels as a cell's background, for the table over time. */
export function categoryCell(score: number | null): string {
  if (score === null) return "text-muted-foreground";
  if (score >= CATEGORY_GOOD) return "bg-emerald-500/15";
  return score >= CATEGORY_FAIR ? "bg-amber-500/20" : "bg-red-500/20";
}

/** "▲ 5.2" / "▼ 3" in percentage points; nothing without an earlier review. */
export function GoerChange({ value, className }: { value: number | null; className?: string }) {
  if (value === null) return null;
  if (value === 0) return <span className={cn("text-muted-foreground", className)}>no change</span>;
  return (
    <span className={cn("whitespace-nowrap font-semibold tabular-nums", value > 0 ? GOER_GOOD : GOER_BAD, className)}>
      {value > 0 ? "▲" : "▼"} {Number(Math.abs(value).toFixed(2))}
    </span>
  );
}

export function AutoFailBadge() {
  return (
    <span className="shrink-0 whitespace-nowrap rounded bg-red-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-red-600 dark:text-red-400">
      Auto fail
    </span>
  );
}

const SHORT_RATING = "text-[10px] font-bold uppercase";

/** One review in a list: its date and rating, then the share of points earned as a bar, and the change. */
export function GoerPastReviewLine({ review }: { review: GoerPastReview }) {
  return (
    <>
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-medium">{fmtReviewDate(review.review_date)}</span>
        <span className={cn(SHORT_RATING, ratingTone(review.rating))}>{review.rating}</span>
      </span>
      <span className="mt-1 flex items-center gap-2 text-[11px] tabular-nums">
        <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted-foreground/20">
          <span
            className={cn("block h-full rounded-full", ratingBar(review.rating))}
            style={{ width: `${review.points_score}%` }}
          />
        </span>
        <span className="w-12 text-end font-semibold">{fmtScore(review.points_score)}</span>
        <span className="w-12 text-end">
          <GoerChange value={review.change} />
        </span>
      </span>
    </>
  );
}

/** The latest reviews side by side, oldest to newest: how the score has been moving. */
export function GoerTrend({ history, count = 5 }: { history: GoerPastReview[]; count?: number }) {
  return (
    <div className="flex items-end gap-1">
      {history
        .slice(0, count)
        .reverse()
        .map((r) => (
          <div key={r.report_number} className="min-w-0 flex-1 text-center tabular-nums">
            <p className="text-[10px] font-semibold">{Math.round(r.points_score)}</p>
            <div className="flex h-12 items-end rounded-sm bg-muted-foreground/10">
              <div className={cn("w-full rounded-sm", ratingBar(r.rating))} style={{ height: `${r.points_score}%` }} />
            </div>
            <p className="text-[9px] leading-tight text-muted-foreground">
              {format(parseISO(r.review_date), "MMM")}
              <br />
              {format(parseISO(r.review_date), "yyyy")}
            </p>
          </div>
        ))}
    </div>
  );
}

/** One of the card's columns: a coloured title with a count, then its rows. */
export function GoerColumn({
  title,
  count,
  tone,
  className,
  children,
}: {
  title: string;
  count?: ReactNode;
  tone?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 rounded-md bg-background/55 px-2.5 py-1.5", className)}>
      <p className="flex shrink-0 items-baseline justify-between gap-2">
        <span className={cn("text-[10px] font-semibold uppercase tracking-wide", tone ?? "text-muted-foreground")}>
          {title}
        </span>
        {count !== undefined && <span className={cn("text-sm font-bold tabular-nums", tone)}>{count}</span>}
      </p>
      <div className="min-h-0 flex-1 divide-y divide-border/40 overflow-y-auto">{children}</div>
    </div>
  );
}

/** A question in a card column: its text, then what happened to it. */
export function GoerLine({ question, detail, autoFail }: { question: string; detail: ReactNode; autoFail?: boolean }) {
  return (
    <div className="py-1">
      <p className="line-clamp-2 text-[11px] leading-snug">{question}</p>
      <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] tabular-nums text-muted-foreground">
        <span className="min-w-0">{detail}</span>
        {autoFail && <AutoFailBadge />}
      </div>
    </div>
  );
}

/** A category in the "Focus on" column: score, change and what it costs. */
export function GoerCategoryLine({
  name,
  score,
  change,
  detail,
}: {
  name: string;
  score: number | null;
  change: number | null;
  detail: ReactNode;
}) {
  return (
    <div className="py-1">
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span className="min-w-0 truncate font-medium">{name}</span>
        <span className={cn("shrink-0 font-semibold tabular-nums", categoryTone(score))}>{fmtScore(score)}</span>
      </div>
      <div className="flex items-baseline justify-between gap-2 text-[10px] tabular-nums text-muted-foreground">
        <span className="min-w-0 truncate">{detail}</span>
        <GoerChange value={change} />
      </div>
    </div>
  );
}
