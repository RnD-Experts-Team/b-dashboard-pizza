import { cn } from "@/lib/utils";

interface ProgressBarProps {
  /** 0..100. `null` = unknown (animated stripe). */
  value: number | null;
  label?: string;
  className?: string;
}

/**
 * A plain bar. Width-based on purpose: `components/ui/progress` slides a
 * translated fill, which runs the wrong way in RTL.
 */
export function ProgressBar({ value, label, className }: ProgressBarProps) {
  const known = value !== null;
  const pct = known ? Math.max(0, Math.min(100, value)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={known ? Math.round(pct) : undefined}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn(
          "h-full rounded-full bg-foreground/70 transition-[width] duration-200",
          !known && "w-full animate-pulse",
        )}
        style={known ? { width: `${pct}%` } : undefined}
      />
    </div>
  );
}
