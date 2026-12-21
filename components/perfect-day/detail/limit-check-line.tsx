"use client";

import { Gauge } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/perfect-day/trigger-time";
import { TONES } from "@/lib/perfect-day/palette";
import { cn } from "@/lib/utils";
import type { TaskInstance } from "@/types/perfect-day.types";
import { useLimitWords } from "../use-limit-words";

/**
 * Why a "missed its limit" task exists: the number, the limit it missed and the day it is about.
 * Nothing for every other task.
 */
export function LimitCheckLine({ task }: { task: TaskInstance }) {
  const t = useTranslations("perfectDay.limit");
  const locale = useLocale();
  const words = useLimitWords();
  const check = task.limit_check;
  if (!check) return null;
  const metric = words.metricName(check.metric, check.label);

  return (
    <div className="flex items-start gap-2 border-t border-border/60 px-3 py-2.5 text-xs">
      <Gauge className={cn("mt-0.5 size-3.5 shrink-0", TONES.due.text)} aria-hidden="true" />
      <p className="min-w-0 leading-relaxed">
        <span className="font-semibold">{t("detail", { metric, value: words.value(check.value, check.unit) })}</span>{" "}
        <span className="text-muted-foreground">
          {t("detailLimit", { condition: words.condition(metric, check.comparison, check.limit, check.unit), day: formatDate(check.business_date, locale) })}
        </span>
      </p>
    </div>
  );
}
