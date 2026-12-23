"use client";

import { useLocale, useTranslations } from "next-intl";
import { NO_NUMBER, points, shortDay } from "@/lib/kpi/format";
import { hasBegun } from "@/lib/kpi/periods";
import { cn } from "@/lib/utils";
import type { KpiWeek, StoreKpiResponse, StoreKpiWeek } from "@/types/kpi.types";
import { KPI_TEXT, KpiCard, KpiNumber, StoreOfMonthChip } from "../shared/kpi-ui";

/** What a week button says under its score, the thing worth knowing first. */
function useWeekNote(): (week: KpiWeek, scored: StoreKpiWeek | undefined) => { text: string; warn: boolean } {
  const t = useTranslations("kpi.store.week");
  return (week, scored) => {
    if (!scored || scored.final_score === null) return { text: week.is_over ? t("noScore") : hasBegun(week) ? t("running") : t("ahead"), warn: false };
    const waiting = scored.disputes.filter((d) => d.status === "pending").length;
    if (!scored.has_final_labor) return { text: t("laborNotFinal"), warn: true };
    if (waiting > 0) return { text: t("waiting", { count: waiting }), warn: false };
    const approved = scored.disputes.filter((d) => d.status === "approved").length;
    if (approved > 0) return { text: t("approved", { count: approved }), warn: false };
    if (scored.disputes.length > 0) return { text: t("rejected", { count: scored.disputes.length }), warn: false };
    return { text: t("noDisputes"), warn: false };
  };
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
                "flex min-w-0 flex-col items-center gap-0.5 rounded-lg border-2 px-1 py-2 text-center outline-none transition-[border-color,background-color,scale] duration-200 motion-safe:active:scale-[0.98]",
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
              {note.warn && <span aria-hidden className="size-1.5 rounded-full bg-amber-500 @[860px]/kpi:hidden" />}
            </button>
          );
        })}
      </div>
    </KpiCard>
  );
}
