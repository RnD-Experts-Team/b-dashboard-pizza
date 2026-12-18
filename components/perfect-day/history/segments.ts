import type { BarSegment } from "@/lib/perfect-day/history";
import { OVERDUE_FILL, TONES } from "@/lib/perfect-day/palette";

/** Emerald is done in time, amber done late, rose missed (a lighter rose for open past late); skipped and open stay grey. */
export const SEGMENT_CLASS: Record<BarSegment, string> = {
  onTime: TONES.done.fill,
  doneLate: TONES.due.fill,
  overdue: OVERDUE_FILL,
  missed: TONES.late.fill,
  skipped: "bg-muted-foreground/45",
  open: "bg-muted-foreground/15",
};

export const TONE_TEXT = {
  better: TONES.done.text,
  worse: TONES.late.text,
  same: "text-muted-foreground",
} as const;
