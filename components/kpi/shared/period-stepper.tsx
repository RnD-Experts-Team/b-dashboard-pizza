"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { shortDay } from "@/lib/kpi/format";
import { comparePeriods, listPeriods, periodKey, shownRange, stepPeriod, usualRange, type PeriodBounds, type PeriodRef } from "@/lib/kpi/periods";
import type { KpiWeek } from "@/types/kpi.types";
import { KpiSelect } from "./kpi-picker";

const ARROW =
  "grid size-11 shrink-0 place-items-center rounded-md outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35";

/** One period back, one forward, and the whole list behind the name in the middle. */
export function PeriodStepper({
  period,
  bounds,
  weeks,
  onChange,
  guideId,
}: {
  period: PeriodRef;
  bounds: PeriodBounds;
  /** The period's real weeks once they are known: they can be edited by hand. */
  weeks?: KpiWeek[] | null;
  onChange: (next: PeriodRef) => void;
  guideId?: string;
}) {
  const t = useTranslations("kpi.period");
  const locale = useLocale();
  const range = shownRange(period, weeks);

  const options = useMemo(
    () =>
      listPeriods(bounds).map((ref) => {
        const { from, to } = usualRange(ref);
        return { value: periodKey(ref), label: t("name", ref), hint: t("range", { from: shortDay(from, locale), to: shortDay(to, locale) }) };
      }),
    [bounds, locale, t],
  );

  return (
    <div data-guide-id={guideId} className="flex w-full min-w-0 items-center gap-1 rounded-lg border bg-card p-1 @[640px]/kpi:w-auto">
      <button
        type="button"
        className={ARROW}
        aria-label={t("previous")}
        disabled={comparePeriods(period, bounds.min) <= 0}
        onClick={() => onChange(stepPeriod(period, -1))}
      >
        <ChevronLeft className="size-4.5 rtl:rotate-180" aria-hidden />
      </button>
      <KpiSelect
        options={options}
        value={periodKey(period)}
        onChange={(key) => {
          const [year, number] = key.split("-").map(Number);
          onChange({ year, period: number });
        }}
        placeholder=""
        searchPlaceholder={t("search")}
        align="center"
        trigger={
          <button
            type="button"
            aria-label={t("choose", { name: t("name", period) })}
            className="group flex h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-md px-2 leading-tight outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring @[640px]/kpi:min-w-44"
          >
            <span className="flex items-center gap-1 font-semibold">
              {t("name", period)}
              <ChevronDown className="size-3.5 opacity-60 transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden />
            </span>
            <span className="text-xs text-muted-foreground">
              {t("range", { from: shortDay(range.from, locale), to: shortDay(range.to, locale) })}
            </span>
          </button>
        }
      />
      <button
        type="button"
        className={ARROW}
        aria-label={t("next")}
        disabled={comparePeriods(period, bounds.max) >= 0}
        onClick={() => onChange(stepPeriod(period, 1))}
      >
        <ChevronRight className="size-4.5 rtl:rotate-180" aria-hidden />
      </button>
    </div>
  );
}
