"use client";

import { useTranslations } from "next-intl";
import { behindDays, doneCount, type DayMark, type MarkState } from "@/lib/perfect-day/review";
import { cn } from "@/lib/utils";
import { formatDateOnly } from "@/lib/utils/date-display";
import type { OutcomeCounts } from "@/types/perfect-day-review.types";
import { OVERDUE_RING, TONES } from "@/lib/perfect-day/palette";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The two small pictures of Task review: the proportional bar of a range    */
/*  (on time / done late / overdue or missed / the rest still to come) and    */
/*  the seven day marks (grey all on time, amber late, red missed or          */
/*  overdue, today ringed).                                                   */
/* ────────────────────────────────────────────────────────────────────────── */

const PERCENT = 100;
const NARROW_WEEKDAY = "EEEEE";

/** Colour of each segment and mark: shared with the legend lines. */
export const SEGMENT = {
  onTime: "bg-emerald-500/45 dark:bg-emerald-400/40",
  late: TONES.due.fill,
  bad: TONES.late.fill,
  toCome: "bg-muted",
} as const;

const SQUARE: Record<MarkState, string> = {
  bad: TONES.late.fill,
  late: TONES.due.fill,
  ok: "bg-emerald-500/45 dark:bg-emerald-400/40",
  none: "border border-border",
};

const HOLLOW = `${OVERDUE_RING} bg-transparent`;
const RING = "outline outline-[1.5px] outline-offset-1 outline-foreground/70";

/** Today's square is ringed; one with something still open past its late time is hollow, because it is not final. */
function squareClass(mark: DayMark): string {
  return cn(mark.open && mark.today ? HOLLOW : SQUARE[mark.state], mark.today && RING);
}

interface DayMarksProps {
  marks: readonly DayMark[];
  size?: "sm" | "md";
  /** A day letter under each square. */
  letters?: boolean;
}

/** Seven small squares, one per day, oldest first. */
export function DayMarks({ marks, size = "sm", letters = false }: DayMarksProps) {
  const t = useTranslations("perfectDayReview.mark");
  const label = t("behind", { n: behindDays(marks), total: marks.length });
  return (
    <span role="img" aria-label={label} className="inline-flex gap-1">
      {marks.map((mark) => (
        <span key={mark.date} className="flex flex-col items-center gap-0.5">
          <i className={cn("block rounded-[3px]", size === "md" ? "size-3.5" : "size-3", squareClass(mark))} />
          {letters && <small className="text-[8.5px] leading-none text-muted-foreground/70">{formatDateOnly(mark.date, NARROW_WEEKDAY)}</small>}
        </span>
      ))}
    </span>
  );
}

/** A row of the range at a glance: on time, done late, overdue or missed; the track is what is still to come. */
export function OutcomeBar({ counts, tall = false }: { counts: OutcomeCounts; tall?: boolean }) {
  const t = useTranslations("perfectDayReview.mark");
  const width = (n: number): string => `${counts.total === 0 ? 0 : (n / counts.total) * PERCENT}%`;
  return (
    <span
      role="img"
      aria-label={t("bar", { done: doneCount(counts), total: counts.total })}
      className={cn("flex gap-px overflow-hidden rounded-full", SEGMENT.toCome, tall ? "h-2" : "h-1.5")}
    >
      <i className={cn("block h-full", SEGMENT.onTime)} style={{ width: width(counts.on_time) }} />
      <i className={cn("block h-full", SEGMENT.late)} style={{ width: width(counts.late_done) }} />
      <i className={cn("block h-full", SEGMENT.bad)} style={{ width: width(counts.overdue + counts.missed) }} />
    </span>
  );
}
