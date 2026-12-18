"use client";

import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { toComeCount } from "@/lib/perfect-day/review";
import { cn } from "@/lib/utils";
import type { OutcomeCounts } from "@/types/perfect-day-review.types";
import { Swatch } from "./kit";
import { SEGMENT } from "./marks";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The two quiet lines under the tiles: what the numbers leave out           */
/*  (skipped, rejected, waiting, on time, to come) and how on time is judged; */
/*  and what is not counted at all (the cleaning walk) with the legend of     */
/*  the bars and the day marks.                                               */
/* ────────────────────────────────────────────────────────────────────────── */

const QUIET = "text-[11.5px] text-muted-foreground";
const bold = (chunks: ReactNode) => <b className="font-medium text-foreground tabular-nums">{chunks}</b>;

/** "Also: 3 skipped or rejected · 3 waiting for an OK · 382 done on time · 187 still to come. On time = …". */
export function TotalsLine({ totals }: { totals: OutcomeCounts }) {
  const t = useTranslations("perfectDayReview.quiet");
  const parts = [
    { key: "skipped", n: totals.skipped + totals.rejected },
    { key: "waiting", n: totals.waiting },
    { key: "onTime", n: totals.on_time },
    { key: "toCome", n: toComeCount(totals) },
  ].filter((part) => part.n > 0);
  return (
    <p className={QUIET}>
      {parts.length > 0 && (
        <>
          {t("also")}{" "}
          {parts.map((part, index) => (
            <span key={part.key}>
              {index > 0 && " · "}
              {t.rich(part.key, { n: part.n, b: bold })}
            </span>
          ))}
          {". "}
        </>
      )}
      {t("formula")}
    </p>
  );
}

interface LegendItem {
  key: string;
  swatch: string;
}

const BAR_ITEMS: readonly LegendItem[] = [
  { key: "onTime", swatch: SEGMENT.onTime },
  { key: "late", swatch: SEGMENT.late },
  { key: "overdue", swatch: SEGMENT.bad },
  { key: "toCome", swatch: "bg-muted-foreground/25" },
];

const DAY_ITEMS: readonly LegendItem[] = [
  { key: "dayLate", swatch: SEGMENT.late },
  { key: "dayBad", swatch: SEGMENT.bad },
  { key: "dayOk", swatch: "bg-muted-foreground/40" },
];

/** "Cleaning areas … are not counted here. Bars: ■ on time · … Days: ■ something late · …; today ringed." */
export function LegendLine({ className }: { className?: string }) {
  const t = useTranslations("perfectDayReview.legend");
  const list = (items: readonly LegendItem[]) =>
    items.map((item, index) => (
      <span key={item.key}>
        {index > 0 && " · "}
        <Swatch className={item.swatch} />
        {t(item.key)}
      </span>
    ));
  return (
    <p className={cn("flex items-start gap-1.5", QUIET, className)}>
      <Sparkles className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
      <span>
        {t("cleaning")} {t("bars")} {list(BAR_ITEMS)}. {t("days")} {list(DAY_ITEMS)}; {t("today")}
      </span>
    </p>
  );
}
