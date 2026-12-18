"use client";

import type { ReactNode } from "react";
import { RefreshCw, ShieldAlert, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { matchPeriod, type DateRange } from "@/lib/perfect-day/review";
import { clockTime } from "@/lib/perfect-day/when";
import { localDayOf } from "@/lib/perfect-day/dates";
import type { OversightCounts } from "@/types/perfect-day-review.types";
import { cn } from "@/lib/utils";
import { formatDateOnly } from "@/lib/utils/date-display";
import { TONES, type Tone as PaletteTone, type ToneToken } from "@/lib/perfect-day/palette";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Task review primitives, on the Perfect Day palette (lib/perfect-day/      */
/*  palette.ts): rose (overdue, missed), amber (done late), emerald (on       */
/*  track) as soft V1 tints and washes, plus the coloured deltas.            */
/* ────────────────────────────────────────────────────────────────────────── */

export type Tone = "muted" | "good" | "warn" | "bad";

/** Review's tones on the shared palette. */
export const PALETTE_TONE: Record<Tone, PaletteTone> = { muted: "quiet", good: "done", warn: "due", bad: "late" };

const pick = (key: keyof ToneToken): Record<Tone, string> => ({
  muted: TONES[PALETTE_TONE.muted][key],
  good: TONES[PALETTE_TONE.good][key],
  warn: TONES[PALETTE_TONE.warn][key],
  bad: TONES[PALETTE_TONE.bad][key],
});

export const TONE_TEXT: Record<Tone, string> = pick("text");
export const TONE_SOFT: Record<Tone, string> = pick("tint");
export const TONE_BORDER_START: Record<Tone, string> = pick("accent");
/** A frame's tinted border and its soft wash. */
export const TONE_FRAME: Record<Tone, string> = pick("frame");
export const TONE_WASH: Record<Tone, string> = pick("wash");
/** Bars, dots and marks. */
export const TONE_FILL: Record<Tone, string> = pick("fill");

/** A small uppercase label over a block (the mock-up's `lbl`). */
export const LABEL = "text-[10px] font-semibold uppercase tracking-wider text-muted-foreground";

/** The grid of the Stores and Tasks tables and of their skeleton: store, bar, overdue, late, other, days, chips. */
export const GRID_WITH_DAYS =
  "grid grid-cols-[minmax(150px,1.1fr)_minmax(130px,1.1fr)_96px_60px_112px_112px_minmax(160px,1.4fr)] gap-3";
/** The People table has no marks. */
export const GRID_NO_DAYS = "grid grid-cols-[minmax(150px,1.1fr)_minmax(130px,1.1fr)_96px_60px_112px_minmax(160px,1.4fr)] gap-3";

/** Tab-panel entrance. */
export const REVIEW_ENTER = "animate-in fade-in-0 slide-in-from-bottom-1 animation-duration-200 ease-out motion-reduce:animate-none";

/** The copy of a sentence starts with a capital in a title or a button ("this week" becomes "This week"). */
export const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What every view of the sheet reads: the page's answer and the filters behind it. */
export interface ReviewContext {
  counts: OversightCounts;
  previous: OversightCounts | null;
  range: DateRange;
  period: { sentence: string; title: string };
  /** Store numbers sent with a list query; undefined = every store (the `/all` twin). */
  stores: string[] | undefined;
  templates: number[];
  all: boolean;
  /** The server clock (ms) the counts were taken at: "overdue" is judged against it. */
  asOfMs: number;
  /** The calendar day of `asOfMs`. */
  today: string;
}

/* ── Period words ────────────────────────────────────────────────────────── */

const SHORT_DAY = "MMM d";

/** "Dec 3 – Dec 9", or the single day. */
export function rangeText(range: DateRange): string {
  const from = formatDateOnly(range.from, SHORT_DAY);
  return range.from === range.to ? from : `${from} – ${formatDateOnly(range.to, SHORT_DAY)}`;
}

/** How the period reads in a sentence ("this week") and in a title ("This week", or the dates of a custom range). */
export function usePeriodText(range: DateRange): { sentence: string; title: string } {
  const t = useTranslations("perfectDayReview.period");
  const preset = matchPeriod(range);
  if (!preset) return { sentence: t("range"), title: rangeText(range) };
  return { sentence: t(preset), title: upperFirst(t(preset)) };
}

/** "since 08:45", or "since Dec 12 08:45" when it began on an earlier day than today. */
export function useSinceText(): (iso: string, today: string) => string {
  const t = useTranslations("perfectDayReview.row");
  return (iso, today) => {
    const day = localDayOf(iso);
    const time = clockTime(iso);
    const when = day === null || day === today ? time : `${formatDateOnly(day, SHORT_DAY)} ${time}`;
    return t("since", { when });
  };
}

/* ── Count pill ──────────────────────────────────────────────────────────── */

export function CountPill({ value, tone = "muted", className }: { value: number | string; tone?: Tone; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums",
        TONE_SOFT[tone],
        TONE_TEXT[tone],
        className,
      )}
    >
      {value}
    </span>
  );
}

/* ── Filter chip ─────────────────────────────────────────────────────────── */

export function FilterChip({
  active,
  onClick,
  children,
  count,
  icon: Icon,
  iconClassName,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
  icon?: LucideIcon;
  iconClassName?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium transition-colors",
        active ? "border-foreground/30 bg-muted text-foreground" : "bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground",
      )}
    >
      {Icon && <Icon className={cn("size-3", iconClassName)} aria-hidden="true" />}
      {children}
      {count != null && <span className="tabular-nums text-muted-foreground/80">{count}</span>}
    </button>
  );
}

/* ── Day heading ─────────────────────────────────────────────────────────── */

const HEADING_DAY = "EEE, MMM d";

/** The sticky day label over a group of rows in the sheet. */
export function DayHeading({ date, count }: { date: string; count?: number }) {
  return (
    <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-background/95 px-1 py-1.5 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground">{formatDateOnly(date, HEADING_DAY)}</span>
      {count != null && <CountPill value={count} />}
    </div>
  );
}

/* ── Delta ───────────────────────────────────────────────────────────────── */

interface DeltaProps {
  /** Change against the previous period: points of on-time %, or a number of tasks. Null = nothing to compare. */
  points: number | null;
  withUnit?: boolean;
  /** Tasks, not points: more than usual is worse (overdue, late, missed). */
  count?: boolean;
  className?: string;
}

/**
 * The change against the previous period. On time: ▲ emerald, ▼ red. Counts of what went wrong: ▲ red, ▼ emerald.
 * ±0 is muted. Nothing when there is nothing to compare.
 */
export function Delta({ points, withUnit = false, count = false, className }: DeltaProps) {
  const t = useTranslations("perfectDayReview.delta");
  if (points === null) return null;
  const size = Math.abs(points);
  const text = withUnit ? t("points", { n: size }) : String(size);
  if (points === 0) {
    return (
      <span className={cn("tabular-nums text-muted-foreground", className)}>
        <span aria-hidden="true">±0</span>
        <span className="sr-only">{t("same")}</span>
      </span>
    );
  }
  const up = points > 0;
  const good = count ? !up : up;
  const words = count ? ({ up: "more", down: "fewer" } as const) : ({ up: "up", down: "down" } as const);
  const spoken = t(up ? words.up : words.down, { n: size });
  return (
    <span className={cn("tabular-nums", good ? TONE_TEXT.good : TONE_TEXT.bad, className)}>
      <span aria-hidden="true">
        {up ? "▲" : "▼"} {text}
      </span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}

/* ── Swatch ──────────────────────────────────────────────────────────────── */

/** A small coloured square in a legend line. */
export function Swatch({ className }: { className: string }) {
  return <span aria-hidden="true" className={cn("me-1 inline-block size-2 rounded-[2px] align-baseline", className)} />;
}

/* ── States ──────────────────────────────────────────────────────────────── */

const SKELETON_ROW_COUNT = 6;
const SKELETON_KEYS = Array.from({ length: SKELETON_ROW_COUNT }, (_, i) => `row-${i}`);

/** Rows of a grid while it loads. */
export function GridSkeleton({ rows = SKELETON_ROW_COUNT }: { rows?: number }) {
  return (
    <div className="divide-y divide-border/60" aria-hidden="true">
      {SKELETON_KEYS.slice(0, rows).map((key) => (
        <div key={key} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

export function ReviewEmpty({
  icon: Icon,
  title,
  body,
  className,
}: {
  icon: LucideIcon;
  title: string;
  body?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2.5 rounded-lg border border-dashed px-4 py-10 text-center animate-in fade-in-0 motion-reduce:animate-none",
        className,
      )}
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-muted">
        <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {body && <p className="mx-auto max-w-sm text-xs text-muted-foreground">{body}</p>}
      </div>
    </div>
  );
}

/** "Couldn't load the review." with a Retry. */
export function ReviewError({ onRetry, className }: { onRetry: () => void; className?: string }) {
  const t = useTranslations("perfectDayReview");
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-2.5 rounded-lg border border-destructive/40 px-4 py-8 text-center animate-in fade-in-0 motion-reduce:animate-none",
        className,
      )}
    >
      <p className="text-sm font-medium text-destructive">{t("error")}</p>
      <Button variant="outline" size="sm" onClick={onRetry} className="gap-1.5">
        <RefreshCw className="size-3.5" aria-hidden="true" />
        {t("retry")}
      </Button>
    </div>
  );
}

/** After a first answer a failed refresh keeps the page and says so, quietly. */
export function RefreshNotice({ time, onRetry }: { time: string; onRetry: () => void }) {
  const t = useTranslations("perfectDayReview.state");
  return (
    <p role="status" className="flex items-center gap-2 text-[11px] text-muted-foreground">
      {t("refreshFailed", { time })}
      <button type="button" onClick={onRetry} className="font-medium text-foreground underline-offset-2 hover:underline">
        {t("retry")}
      </button>
    </p>
  );
}

/** Shown instead of the page when neither oversight rule lets the user in. */
export function ReviewNoAccess() {
  const t = useTranslations("perfectDayReview");
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
      <ShieldAlert className="size-10 text-muted-foreground" aria-hidden="true" />
      <p className="font-medium">{t("noAccess")}</p>
    </div>
  );
}
