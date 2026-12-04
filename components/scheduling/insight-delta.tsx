import { cn } from "@/lib/utils";
import { deltaPercent, deltaText } from "@/lib/scheduling/day-plan";

/**
 * Expected sales against last year's, as a coloured percentage: green above,
 * red below, quiet when it is level. The colours are the ones every other
 * delta in the app uses. Renders nothing when last year has nothing to compare.
 */
export function InsightDelta({
  expected,
  lastYear,
  className,
}: {
  expected: number;
  lastYear: number;
  className?: string;
}) {
  const pct = deltaPercent(expected, lastYear);
  if (pct === null) return null;

  return (
    <span
      className={cn(
        "font-semibold tabular-nums",
        pct > 0 && "text-emerald-700 dark:text-emerald-400",
        pct < 0 && "text-red-600 dark:text-red-400",
        pct === 0 && "text-muted-foreground",
        className,
      )}
    >
      {deltaText(pct)}
    </span>
  );
}
