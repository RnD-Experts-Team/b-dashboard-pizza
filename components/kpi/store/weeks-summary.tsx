"use client";

import { useLocale, useTranslations } from "next-intl";
import { MessageSquareWarning } from "lucide-react";
import { weekDisputeStatus } from "@/lib/kpi/disputes";
import { NO_NUMBER, points, shortDay } from "@/lib/kpi/format";
import { laborOf } from "@/lib/kpi/labor";
import { hasBegun } from "@/lib/kpi/periods";
import { cn } from "@/lib/utils";
import type { DisputeStatus, KpiWeek, StoreKpiResponse, StoreKpiWeek } from "@/types/kpi.types";
import { KPI_TEXT, KpiCard, KpiNumber, StoreOfMonthChip } from "../shared/kpi-ui";

interface WeekNote {
  /** Under the score: the thing worth knowing first. */
  text: string;
  warn: boolean;
  /** The week was disputed. Its own mark, because the note may be about something else. */
  dispute: { status: DisputeStatus; text: string } | null;
}

const DISPUTE_NOTE = { pending: "waiting", approved: "approved", rejected: "rejected" } as const;

function useWeekNote(): (week: KpiWeek, scored: StoreKpiWeek | undefined) => WeekNote {
  const t = useTranslations("kpi.store.week");
  return (week, scored) => {
    const status = scored ? weekDisputeStatus(scored) : null;
    const count = scored?.disputes.filter((dispute) => dispute.status === status).length ?? 0;
    const dispute = status && { status, text: t(DISPUTE_NOTE[status], { count }) };
    if (!scored || scored.final_score === null) return { text: week.is_over ? t("noScore") : hasBegun(week) ? t("running") : t("ahead"), warn: false, dispute };
    const labor = laborOf(scored);
    if (labor !== "final") return { text: labor === "estimated" ? t("laborEstimated") : t("laborNotFinal"), warn: true, dispute };
    return { text: dispute?.text ?? t("noDisputes"), warn: false, dispute };
  };
}

/** Solid, because the badge sits across the week's border. */
const MARK: Record<DisputeStatus, string> = {
  pending: "bg-amber-400 text-amber-950",
  approved: "bg-emerald-700 text-white dark:bg-emerald-500 dark:text-emerald-950",
  rejected: "bg-neutral-500 text-white dark:bg-neutral-400 dark:text-neutral-950",
};

/** "You disputed something here": the same bubble on every such week, its colour says how it went. */
function DisputeMark({ status, text, spoken }: { status: DisputeStatus; text: string; spoken: boolean }) {
  return (
    <span
      key={status}
      title={text}
      className={cn(
        "absolute -end-1.5 -top-2 grid size-5 place-items-center rounded-full ring-2 ring-card @[860px]/kpi:end-2.5 @[860px]/kpi:-top-2.5 @[860px]/kpi:size-6",
        "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-50 motion-safe:duration-300",
        MARK[status],
      )}
    >
      <MessageSquareWarning className="size-3 @[860px]/kpi:size-3.5" aria-hidden />
      {spoken && <span className="sr-only">{text}</span>}
    </span>
  );
}

/** The first thing on the page: the period's one number, then its weeks. */
export function WeeksSummary({
  kpi,
  selected,
  onSelect,
}: {
  kpi: StoreKpiResponse;
  selected: string | null;
  onSelect: (weekStart: string) => void;
}) {
  const t = useTranslations("kpi.store");
  const tPeriod = useTranslations("kpi.period");
  const locale = useLocale();
  const noteFor = useWeekNote();
  const byStart = new Map(kpi.store.weeks.map((week) => [week.week_start, week]));
  const scoredCount = kpi.store.weeks.filter((week) => week.final_score !== null).length;
  const running = kpi.weeks.some((week) => !week.is_over);

  return (
    <KpiCard aria-label={t("summary")} className="flex flex-col @[860px]/kpi:flex-row @[860px]/kpi:items-stretch">
      <div
        data-guide-id="kpi-number"
        className="flex shrink-0 items-center gap-4 px-4 pt-4 pb-2 @[860px]/kpi:w-64 @[860px]/kpi:flex-col @[860px]/kpi:items-start @[860px]/kpi:justify-center @[860px]/kpi:gap-0.5 @[860px]/kpi:px-6 @[860px]/kpi:py-5"
      >
        <KpiNumber
          value={kpi.store.kpi}
          className="font-heading text-[60px] leading-none font-semibold @[860px]/kpi:order-2 @[860px]/kpi:text-[64px]"
        />
        <div className="min-w-0 @[860px]/kpi:contents">
          <p className="font-semibold @[860px]/kpi:order-1">{running ? t("kpiSoFar") : t("kpi")}</p>
          <p className="text-[13px] text-muted-foreground @[860px]/kpi:order-3">
            {scoredCount > 0 ? t("average", { count: scoredCount }) : t("nothingYet")}
          </p>
          {kpi.is_store_of_month && <StoreOfMonthChip className="mt-1.5 @[860px]/kpi:order-4" />}
        </div>
      </div>

      <div
        role="group"
        aria-label={t("weeks")}
        data-guide-id="kpi-weeks"
        className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fit,minmax(66px,1fr))] gap-2 p-3 @[860px]/kpi:grid-cols-[repeat(auto-fit,minmax(140px,1fr))]"
      >
        {kpi.weeks.map((week) => {
          const scored = byStart.get(week.week_start);
          const final = scored?.final_score ?? null;
          const changed = scored != null && scored.score !== null && final !== null && scored.score !== final;
          const note = noteFor(week, scored);
          const on = week.week_start === selected;
          return (
            <button
              key={week.week_start}
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(week.week_start)}
              className={cn(
                "relative flex min-w-0 flex-col items-center gap-0.5 rounded-lg border-2 px-1 py-2 text-center outline-none transition-[border-color,background-color,scale] duration-200 motion-safe:active:scale-[0.98]",
                "@[860px]/kpi:min-h-27 @[860px]/kpi:items-start @[860px]/kpi:gap-1 @[860px]/kpi:px-3.5 @[860px]/kpi:py-3 @[860px]/kpi:text-start",
                "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                on ? "border-primary bg-card" : "border-border bg-muted/50 hover:border-foreground/30 hover:bg-card",
              )}
            >
              <span className="text-xs text-muted-foreground @[860px]/kpi:hidden">{shortDay(week.week_start, locale)}</span>
              <span className="hidden text-[13px] font-semibold @[860px]/kpi:inline">
                {tPeriod("range", { from: shortDay(week.week_start, locale), to: shortDay(week.week_end, locale) })}
              </span>
              <span className="flex flex-col items-center @[860px]/kpi:flex-row @[860px]/kpi:items-baseline @[860px]/kpi:gap-2">
                {final === null ? (
                  <span aria-hidden className="text-xl leading-tight font-bold text-muted-foreground @[860px]/kpi:font-heading @[860px]/kpi:text-4xl @[860px]/kpi:font-semibold">
                    {NO_NUMBER}
                  </span>
                ) : (
                  <KpiNumber
                    value={final}
                    className="text-xl leading-tight font-bold @[860px]/kpi:font-heading @[860px]/kpi:text-4xl @[860px]/kpi:font-semibold"
                  />
                )}
                {changed && (
                  <span className="text-[11px] text-muted-foreground tabular-nums @[860px]/kpi:text-[13px]">
                    {t("was", { score: points(scored.score) })}
                  </span>
                )}
              </span>
              {/* On a phone the note is only a dot: the week's own card below spells it out. */}
              <span className={cn("sr-only text-xs text-balance @[860px]/kpi:not-sr-only @[860px]/kpi:mt-auto", note.warn ? KPI_TEXT.amber : "text-muted-foreground")}>
                {note.text}
              </span>
              {note.dispute && <DisputeMark {...note.dispute} spoken={note.dispute.text !== note.text} />}
              {note.warn && <span aria-hidden className="size-1.5 rounded-full bg-amber-500 @[860px]/kpi:hidden" />}
            </button>
          );
        })}
      </div>
    </KpiCard>
  );
}
