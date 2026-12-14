"use client";

import { useTranslations } from "next-intl";
import { Clock, TimerReset, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useScreenVisitStore } from "@/lib/store/screen-visit.store";
import { formatClock, useVisitClock } from "./use-visit-clock";

const MS_PER_SECOND = 1_000;

interface VisitTimerProps {
  /** "bar": the Screens page's dark control bar. "pip": the compact mini-player strip. */
  variant?: "bar" | "pip";
  className?: string;
}

/**
 * Time left on the visit, and — only in its last extend window — the Extend button.
 * Renders nothing without a running visit.
 */
export function VisitTimer({ variant = "bar", className }: VisitTimerProps) {
  const t = useTranslations("screenVisit");
  const visit = useScreenVisitStore((s) => s.visit);
  const extend = useScreenVisitStore((s) => s.extend);
  const isExtending = useScreenVisitStore((s) => s.isExtending);
  const extendError = useScreenVisitStore((s) => s.extendError);
  const { secondsLeft, canExtend } = useVisitClock();

  if (!visit || secondsLeft === null) return null;

  const compact = variant === "pip";

  return (
    <div
      data-slot="visit-timer"
      className={cn("flex items-center gap-2", compact ? "text-[11px]" : "text-xs", className)}
      role="timer"
      aria-live={canExtend ? "assertive" : "off"}
    >
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium tabular-nums",
          canExtend ? "bg-amber-400/15 text-amber-300" : "bg-white/10 text-white/70",
        )}
        title={t("timedBadge")}
      >
        <Clock className="h-3 w-3" />
        {t("timeLeft", { time: formatClock(secondsLeft) })}
      </span>

      {canExtend && (
        <>
          {!compact && <span className="hidden text-amber-300/80 md:inline">{t("extendHint")}</span>}
          <button
            type="button"
            onClick={() => void extend()}
            disabled={isExtending}
            className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-0.5 font-semibold text-black transition-colors hover:bg-amber-300 disabled:opacity-60"
          >
            {isExtending ? <Loader2 className="h-3 w-3 animate-spin" /> : <TimerReset className="h-3 w-3" />}
            {isExtending ? t("extending") : t("extend", { minutes: visit.extendMinutes })}
          </button>
        </>
      )}

      {extendError === "failed" && <span className="text-red-400">{t("extendFailed")}</span>}
      {extendError === "too_early" && !canExtend && (
        <span className="text-white/50">{t("extendNotYet", { seconds: Math.round(visit.extendWindowMs / MS_PER_SECOND) })}</span>
      )}
    </div>
  );
}
