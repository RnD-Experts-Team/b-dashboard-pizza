"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { BASELINE_WEEK_DAYS, type ReviewKpis } from "@/lib/perfect-day/review";
import { cn } from "@/lib/utils";
import { Delta, LABEL, REVIEW_ENTER, TONE_FRAME, TONE_TEXT, TONE_WASH, useSinceText, type Tone } from "./kit";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Four tiles: On time so far · Overdue, still open · Done late · Missed.    */
/*  Each carries its change against the previous 7 days (worse red, better    */
/*  emerald) and one quiet line under the number.                             */
/* ────────────────────────────────────────────────────────────────────────── */

const SKELETON_TILES = ["a", "b", "c", "d"] as const;
const JOIN = " · ";

interface TileProps {
  label: string;
  value: ReactNode;
  tone?: Tone;
  delta: ReactNode;
  sub: string;
  alert?: boolean;
}

function Tile({ label, value, tone = "muted", delta, sub, alert = false }: TileProps) {
  return (
    <div className={cn("rounded-xl border bg-card px-3.5 py-3", TONE_WASH[tone], alert ? TONE_FRAME.bad : TONE_FRAME[tone])}>
      <div className={LABEL}>{label}</div>
      <div className={cn("mt-1 flex items-baseline gap-2 text-[22px] font-semibold leading-tight tracking-tight tabular-nums", tone === "muted" ? "text-foreground" : TONE_TEXT[tone])}>
        {value}
        <span className="text-[11px] font-medium tracking-normal">{delta}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>
    </div>
  );
}

interface KpiTilesProps {
  kpis: ReviewKpis;
  /** The range still runs today: "On time so far". */
  soFar: boolean;
  today: string;
}

export function KpiTiles({ kpis, soFar, today }: KpiTilesProps) {
  const t = useTranslations("perfectDayReview.kpi");
  const since = useSinceText();
  const baseline = t(kpis.baselineDays === BASELINE_WEEK_DAYS ? "baselineWeek" : "baselinePrevious");
  const { onTime, overdue, late, missed } = kpis;

  const onTimeSub = onTime.before === null ? t("noBaseline") : t("vsPercent", { percent: onTime.before, baseline });
  const overdueSub = [
    overdue.stores > 0 ? t("atStores", { n: overdue.stores }) : null,
    overdue.since ? t("oldest", { when: since(overdue.since, today) }) : null,
  ].filter((part): part is string => part !== null);
  const countSub = (stores: number, usual: number | null): string =>
    [stores > 0 ? t("atStores", { n: stores }) : null, usual !== null ? t("usual", { n: usual }) : null]
      .filter((part): part is string => part !== null)
      .join(JOIN);

  return (
    <div className={cn("grid grid-cols-2 gap-2.5 lg:grid-cols-4", REVIEW_ENTER)}>
      <Tile
        label={t(soFar ? "onTimeSoFar" : "onTime")}
        value={onTime.percent === null ? "—" : `${onTime.percent}%`}
        delta={<Delta points={onTime.points} withUnit />}
        sub={onTimeSub}
      />
      <Tile
        label={t("overdue")}
        value={overdue.value}
        tone={overdue.value > 0 ? "bad" : "muted"}
        alert={overdue.value > 0}
        delta={<Delta points={overdue.delta} count />}
        sub={overdueSub.length > 0 ? overdueSub.join(JOIN) : t("nothingOpen")}
      />
      <Tile
        label={t("late")}
        value={late.value}
        tone={late.value > 0 ? "warn" : "muted"}
        delta={<Delta points={late.delta} count />}
        sub={countSub(late.stores, late.usual)}
      />
      <Tile
        label={t("missed")}
        value={missed.value}
        tone={missed.value > 0 ? "bad" : "muted"}
        delta={<Delta points={missed.delta} count />}
        sub={countSub(missed.stores, missed.usual)}
      />
    </div>
  );
}

export function KpiTilesSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {SKELETON_TILES.map((key) => (
        <div key={key} className="space-y-2 rounded-xl border bg-card px-3.5 py-3">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="h-6 w-16" />
          <Skeleton className="h-3 w-32" />
        </div>
      ))}
    </div>
  );
}
