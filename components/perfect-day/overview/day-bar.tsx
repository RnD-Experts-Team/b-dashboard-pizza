"use client";

import { useTranslations } from "next-intl";
import { BUCKET_ORDER, type Bucket, type BucketCounts } from "@/lib/perfect-day/day-story";
import { cn } from "@/lib/utils";
import { TONES } from "@/lib/perfect-day/palette";

/** One colour per part of the day (lib/perfect-day/palette.ts): emerald done, rose late, amber due, violet waiting for an OK, greys for the rest. */
const SEGMENT_CLASS: Record<Bucket, string> = {
  done: TONES.done.fill,
  late: TONES.late.fill,
  due: TONES.due.fill,
  stopped: "bg-muted-foreground/50",
  approve: TONES.approve.fill,
  toCome: "bg-foreground/15",
};

interface SegmentBarProps {
  counts: BucketCounts;
  /** Thinner, for an area row. */
  thin?: boolean;
  /** Which parts to draw; the day bar draws all six. */
  parts?: readonly Bucket[];
  className?: string;
}

/** The segmented bar: each part is as wide as its share of the tasks. A part of none is not drawn. */
export function SegmentBar({ counts, thin = false, parts = BUCKET_ORDER, className }: SegmentBarProps) {
  return (
    <div aria-hidden="true" className={cn("flex gap-0.5 overflow-hidden rounded-full bg-muted", thin ? "h-1" : "h-1.5", className)}>
      {parts
        .filter((part) => counts[part] > 0)
        .map((part) => (
          <i key={part} className={cn("block h-full", SEGMENT_CLASS[part])} style={{ flex: `${counts[part]} 1 0%` }} />
        ))}
    </div>
  );
}

interface DayLegendProps {
  counts: BucketCounts;
  total: number;
}

/** The bar's legend: one dot and count per part that is not empty, then "13 / 50". */
export function DayLegend({ counts, total }: DayLegendProps) {
  const t = useTranslations("perfectDay.overview.legend");
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      {BUCKET_ORDER.filter((part) => counts[part] > 0).map((part) => (
        <span key={part} className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className={cn("inline-block size-1.5 rounded-[2px]", SEGMENT_CLASS[part])} />
          {t(part, { count: counts[part] })}
        </span>
      ))}
      <span className="ms-auto tabular-nums">{t("ratio", { done: counts.done, total })}</span>
    </div>
  );
}
