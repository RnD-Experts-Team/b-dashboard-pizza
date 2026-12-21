"use client";

import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** A shift rating is 1 to this many stars. */
export const MAX_STARS = 5;
const STAR_INDEXES = Array.from({ length: MAX_STARS }, (_, i) => i);
const PERCENT = 100;
const AVERAGE_DIGITS = 1;
const NO_VALUE = "—";

export type RatingStarsSize = "sm" | "md";

const SIZE_CLASS: Record<RatingStarsSize, string> = {
  sm: "size-3",
  md: "size-4",
};

const EMPTY_STAR = "fill-muted text-muted-foreground/40";
const FILLED_STAR = "fill-amber-400 text-amber-500 dark:fill-amber-300 dark:text-amber-300";

/** An average with one decimal ("3.6"); "—" for no rating yet, never 0. */
export function formatRatingAverage(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return NO_VALUE;
  return value.toLocaleString(undefined, {
    minimumFractionDigits: AVERAGE_DIGITS,
    maximumFractionDigits: AVERAGE_DIGITS,
  });
}

/** How much of star `index` (0-based) is lit for `value`: 0 to 100 percent. */
function fillPercent(value: number, index: number): number {
  const lit = Math.min(Math.max(value - index, 0), 1);
  return Math.round(lit * PERCENT);
}

/**
 * Read-only stars for a rating or an average (3.6 lights three stars and
 * 60% of the fourth). `null` draws five empty stars and reads "Not rated".
 */
export function RatingStars({
  value,
  size = "md",
  className,
}: {
  value: number | null | undefined;
  size?: RatingStarsSize;
  className?: string;
}) {
  const t = useTranslations("shiftRatings.stars");
  const rated = typeof value === "number" && Number.isFinite(value);
  const label = rated ? t("label", { value: formatRatingAverage(value) }) : t("notRated");
  const starClass = SIZE_CLASS[size];

  return (
    <span role="img" aria-label={label} className={cn("inline-flex items-center gap-0.5", className)}>
      {STAR_INDEXES.map((index) => {
        const percent = rated ? fillPercent(value, index) : 0;
        return (
          <span key={index} className={cn("relative inline-block shrink-0", starClass)} aria-hidden="true">
            <Star className={cn("absolute inset-0", starClass, EMPTY_STAR)} />
            {percent > 0 && (
              <span className="absolute inset-y-0 start-0 overflow-hidden" style={{ width: `${percent}%` }}>
                <Star className={cn("absolute start-0 top-0", starClass, FILLED_STAR)} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
