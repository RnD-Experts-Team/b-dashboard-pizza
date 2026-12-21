"use client";

import { useLocale, useTranslations } from "next-intl";
import { useLimitWords } from "@/components/perfect-day/use-limit-words";
import { TONES } from "@/lib/perfect-day/palette";
import { formatDate } from "@/lib/perfect-day/trigger-time";
import { cn } from "@/lib/utils";
import type { MetricUnit, TriggerPreview } from "@/types/perfect-day-admin.types";

interface Props {
  history: NonNullable<TriggerPreview["limit_history"]>;
  storeName: string;
  unit: MetricUnit;
}

/** "Last 7 days at <store>": yesterday's-number checks as they would have gone, newest first. */
export function LimitHistory({ history, storeName, unit }: Props) {
  const t = useTranslations("perfectDayAdmin.triggerPreview.limitHistory");
  const locale = useLocale();
  const words = useLimitWords();
  if (history.length === 0) return null;
  const misses = history.filter((day) => day.missed).length;

  return (
    <section aria-label={t("title", { store: storeName })} className="space-y-1.5 rounded-lg border bg-card px-2.5 py-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h5 className="text-xs font-semibold">{t("title", { store: storeName })}</h5>
        <span className="text-[11px] text-muted-foreground">{t("summary", { count: misses, days: history.length })}</span>
      </div>
      <ul className="divide-y divide-border/50 text-xs tabular-nums">
        {history.map((day) => (
          <li key={day.business_date} className="flex items-center justify-between gap-2 py-1">
            <span className="text-muted-foreground">{formatDate(day.business_date, locale)}</span>
            <span className="font-medium">{day.value === null ? t("noData") : words.value(day.value, unit)}</span>
            <span className={cn("min-w-24 text-end text-[11px] font-medium", day.missed ? TONES.due.text : "text-muted-foreground")}>
              {day.missed ? t("wouldMake") : t("inside")}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
