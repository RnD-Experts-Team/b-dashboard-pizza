"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PENALTY_LINE, canDisputeLine, canDisputePenalty, disputeFor } from "@/lib/kpi/disputes";
import { points, shortDay, signedPoints } from "@/lib/kpi/format";
import { laborOf } from "@/lib/kpi/labor";
import { cn } from "@/lib/utils";
import type { KpiLine, KpiWeek, ScoreDispute, StoreKpiWeek } from "@/types/kpi.types";
import { DisputeChip, KPI_CONTROL, KPI_TEXT, KpiCard, KpiCardHeader, PointsBar, PointsLegend, type BarPart } from "../shared/kpi-ui";

/** What is being disputed: a line, or the week's penalty. */
export interface DisputeTarget {
  line: string;
  label: string;
  lost: number;
}

/** One grid for the heading and every row, so the columns line up. Stacks when there is no room. */
const ROW =
  "@[780px]/kpi:grid @[780px]/kpi:grid-cols-[minmax(130px,1.1fr)_minmax(180px,2fr)_64px_92px_minmax(176px,auto)] @[780px]/kpi:items-center @[780px]/kpi:gap-x-5";

export function WeekBreakdown({
  week,
  scored,
  canDispute,
  onDispute,
}: {
  week: KpiWeek;
  scored: StoreKpiWeek;
  canDispute: boolean;
  onDispute: (target: DisputeTarget) => void;
}) {
  const t = useTranslations("kpi.store");
  const locale = useLocale();
  const [highlight, setHighlight] = useState<BarPart | null>(null);
  const [showFull, setShowFull] = useState(false);

  // What lost points comes first; a line with everything has nothing to tell.
  const { short, full } = useMemo(
    () => ({
      short: scored.lines.filter((line) => line.lost > 0).sort((a, b) => b.lost - a.lost),
      full: scored.lines.filter((line) => line.lost <= 0),
    }),
    [scored.lines],
  );
  // With nothing lost there is nothing to fold behind.
  const folded = !showFull && short.length > 0 && full.length > 0;
  const labor = laborOf(scored);
  const changed = scored.score !== null && scored.final_score !== null && scored.score !== scored.final_score;

  const row = (line: KpiLine, hiddenOnPhone: boolean) => (
    <LineRow
      key={line.key}
      line={line}
      dispute={disputeFor(scored, line.key)}
      highlight={highlight}
      hiddenOnPhone={hiddenOnPhone}
      onDispute={canDispute && canDisputeLine(scored, line) ? () => onDispute({ line: line.key, label: line.label, lost: line.lost }) : null}
    />
  );

  return (
    <KpiCard aria-label={t("breakdown")} data-guide-id="kpi-breakdown">
      <KpiCardHeader
        title={t("weekOf", { from: shortDay(week.week_start, locale), to: shortDay(week.week_end, locale) })}
        note={
          changed
            ? t("changed", { score: points(scored.score), final: points(scored.final_score) })
            : t("unchanged", { score: points(scored.final_score) })
        }
      >
        <PointsLegend highlight={highlight} onHighlight={setHighlight} />
      </KpiCardHeader>

      {labor !== "final" && (
        <p className="flex items-start gap-2 border-b bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900 sm:px-5 dark:bg-amber-400/10 dark:text-amber-200">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {labor === "estimated" ? t("laborEstimate") : t("laborNote")}
        </p>
      )}

      <div aria-hidden className={cn("hidden border-b px-5 py-2.5 text-xs font-semibold text-muted-foreground", ROW)}>
        <span>{t("col.line")}</span>
        <span>{t("col.points")}</span>
        <span className="text-end">{t("col.lost")}</span>
        <span className="text-end">{t("col.returned")}</span>
        <span className="text-end">{t("col.dispute")}</span>
      </div>

      {scored.lines.length === 0 ? (
        <p className="px-5 py-8 text-muted-foreground">{t("noLines")}</p>
      ) : (
        <ul>
          {short.map((line) => row(line, false))}
          {full.length > 0 && short.length > 0 && (
            <li className="border-b last:border-b-0 @[780px]/kpi:hidden">
              <button
                type="button"
                aria-expanded={showFull}
                onClick={() => setShowFull(!showFull)}
                className="flex min-h-13 w-full items-center justify-between gap-3 px-4 text-start outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                {showFull ? t("hideFull") : t("moreFull", { count: full.length })}
                <ChevronDown className={cn("size-4.5 shrink-0 transition-transform duration-200", showFull && "rotate-180")} aria-hidden />
              </button>
            </li>
          )}
          {full.map((line) => row(line, folded))}
        </ul>
      )}

      <PenaltyStrip
        scored={scored}
        onDispute={
          canDispute && canDisputePenalty(scored)
            ? () => onDispute({ line: PENALTY_LINE, label: t("penalty.name"), lost: scored.non_negotiable.penalty })
            : null
        }
      />
    </KpiCard>
  );
}

function LineRow({
  line,
  dispute,
  highlight,
  hiddenOnPhone,
  onDispute,
}: {
  line: KpiLine;
  dispute: ScoreDispute | null;
  highlight: BarPart | null;
  hiddenOnPhone: boolean;
  onDispute: (() => void) | null;
}) {
  const t = useTranslations("kpi.store");
  return (
    <li
      className={cn(
        "flex flex-col gap-2 border-b px-4 py-3.5 transition-colors duration-200 last:border-b-0 sm:px-5 @[780px]/kpi:min-h-15 @[780px]/kpi:py-2 @[780px]/kpi:hover:bg-muted/40",
        ROW,
        hiddenOnPhone && "hidden",
        !hiddenOnPhone && "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300",
      )}
    >
      {/* Phone: name and points share the first line. */}
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold wrap-anywhere">{line.label}</p>
          {line.actual_percent !== null && (
            <p className="text-xs text-muted-foreground tabular-nums">{t("actual", { percent: points(line.actual_percent) })}</p>
          )}
        </div>
        <PointsText line={line} className="@[780px]/kpi:hidden" />
      </div>

      <div className="flex min-w-0 items-center gap-3">
        <PointsBar score={line.score} returned={line.returned} max={line.max} highlight={highlight} />
        <PointsText line={line} className="hidden w-16 text-end @[780px]/kpi:inline" />
      </div>

      {/* Phone: lost and given back in words, with the action beside them. */}
      <div className="flex min-h-7 items-center justify-between gap-3 @[780px]/kpi:contents">
        <p className="min-w-0 @[780px]/kpi:hidden">
          {line.lost > 0 ? (
            <span className={KPI_TEXT.red}>{t("lost", { points: points(line.lost) })}</span>
          ) : (
            <span className="text-muted-foreground">{t("fullPoints")}</span>
          )}
          {line.returned > 0 && (
            <span className={cn("ms-2 font-semibold", KPI_TEXT.green)}>{t("returned", { points: points(line.returned) })}</span>
          )}
        </p>
        <span className={cn("hidden text-end tabular-nums @[780px]/kpi:inline", line.lost > 0 ? KPI_TEXT.red : "text-muted-foreground")}>
          <span className="sr-only">{t("col.lost")} </span>
          {line.lost > 0 ? points(-line.lost) : "0"}
        </span>
        <span className={cn("hidden text-end font-semibold tabular-nums @[780px]/kpi:inline", KPI_TEXT.green)}>
          {line.returned > 0 && (
            <>
              <span className="sr-only">{t("col.returned")} </span>
              {signedPoints(line.returned)}
            </>
          )}
        </span>
        <div className="flex shrink-0 justify-end">
          {dispute ? (
            <DisputeChip status={dispute.status} />
          ) : (
            onDispute && (
              <Button variant="outline" className={cn(KPI_CONTROL, "bg-card")} aria-label={t("disputeLine", { line: line.label })} onClick={onDispute}>
                {t("dispute")}
              </Button>
            )
          )}
        </div>
      </div>
    </li>
  );
}

function PointsText({ line, className }: { line: KpiLine; className?: string }) {
  return (
    <span className={cn("shrink-0 whitespace-nowrap tabular-nums", className)} dir="ltr">
      <strong>{points(line.score)}</strong>
      {line.max !== null && <span className="text-muted-foreground"> / {points(line.max)}</span>}
    </span>
  );
}

/** Taken off the whole week, so it sits under the lines and not among them. */
function PenaltyStrip({ scored, onDispute }: { scored: StoreKpiWeek; onDispute: (() => void) | null }) {
  const t = useTranslations("kpi.store");
  const { downtime, other, penalty, returned } = scored.non_negotiable;
  if (penalty <= 0 && returned <= 0 && downtime <= 0 && other <= 0) return null;
  const dispute = disputeFor(scored, PENALTY_LINE);
  return (
    <div data-guide-id="kpi-penalty" className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t bg-muted/50 px-4 py-3.5 sm:px-5">
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-semibold">{t("penalty.title")}</p>
        <p className="text-[13px] text-pretty text-muted-foreground">
          {t("penalty.detail", { downtime: points(downtime), other: points(other) })}
        </p>
      </div>
      <div className="flex items-baseline gap-3 tabular-nums">
        <span className={cn("font-heading text-[22px] font-semibold", penalty > 0 ? KPI_TEXT.red : "text-muted-foreground")}>
          {penalty > 0 ? points(-penalty) : "0"}
        </span>
        {returned > 0 && <span className={cn("text-[13px] font-semibold", KPI_TEXT.green)}>{t("returned", { points: points(returned) })}</span>}
      </div>
      {dispute ? (
        <DisputeChip status={dispute.status} />
      ) : (
        onDispute && (
          <Button
            variant="outline"
            className={cn(KPI_CONTROL, "bg-card")}
            aria-label={t("disputeLine", { line: t("penalty.name") })}
            onClick={onDispute}
          >
            {t("dispute")}
          </Button>
        )
      )}
    </div>
  );
}
