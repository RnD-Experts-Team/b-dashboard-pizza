"use client";

import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** The highest rating: a step is rated 1..MAX_RATING. */
const MAX_RATING = 5;
/** The ratings, lowest first: 1 Poor … 5 Great. */
const RATINGS: readonly number[] = Array.from({ length: MAX_RATING }, (_, index) => index + 1);

const STAR_ON = "fill-amber-400 text-amber-500 dark:fill-amber-400 dark:text-amber-400";
const STAR_OFF = "fill-transparent text-muted-foreground/50";

interface RatingFieldProps {
  /** The saved or typed rating as text ("" = none yet). */
  value: string;
  onPick: (value: string) => void;
  label: string;
  /** The employee rated (the task's subject): named in the field, since the step title can't hold a name. */
  subject?: string | null;
  /** Read only: a done task, or someone who may not answer. */
  disabled?: boolean;
}

/**
 * A rating step: five stars big enough for a touch screen (44 px each), with the word for
 * the picked one ("4 · Good"). Read only once the task is done.
 */
export function RatingField({ value, onPick, label, subject, disabled }: RatingFieldProps) {
  const t = useTranslations("perfectDay.answer.rating");
  const picked = RATINGS.find((rating) => String(rating) === value) ?? 0;
  const name = subject?.trim() ?? "";
  const groupLabel = name ? t("groupLabel", { name }) : label;
  const scale = name ? t("scaleFor", { name }) : t("scale");

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div role="radiogroup" aria-label={groupLabel} className="flex items-center">
        {RATINGS.map((rating) => (
          <button
            key={rating}
            type="button"
            role="radio"
            aria-checked={picked === rating}
            aria-label={t("starLabel", { value: rating, word: t(`word.${rating}`) })}
            disabled={disabled}
            onClick={() => onPick(String(rating))}
            className={cn(
              "flex size-11 items-center justify-center rounded-md transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              disabled ? "cursor-default" : "hover:bg-muted",
            )}
          >
            <Star aria-hidden="true" className={cn("size-7", rating <= picked ? STAR_ON : STAR_OFF)} />
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {picked > 0 ? t("picked", { value: picked, word: t(`word.${picked}`) }) : scale}
      </p>
    </div>
  );
}
