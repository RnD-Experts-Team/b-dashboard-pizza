"use client";

import type { ReactNode } from "react";
import { ArrowRight, ChevronRight, CircleCheck, Minus, Repeat, Store, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BASELINE_WEEK_DAYS, type Pattern, type ReviewRow, type ReviewStory, type StorySeverity } from "@/lib/perfect-day/review";
import { cn } from "@/lib/utils";
import { LABEL, REVIEW_ENTER, TONE_BORDER_START, TONE_FRAME, TONE_TEXT, TONE_WASH, useSinceText, type Tone } from "./kit";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The story: what is wrong in one headline, three clickable bullets         */
/*  (Worst store, Pattern across stores, Trend) and ONE button, "Open the     */
/*  worst store". Red border while something is overdue or missed, amber for  */
/*  done late or waiting, emerald when everything is on time.                 */
/* ────────────────────────────────────────────────────────────────────────── */

const SEVERITY_TONE: Record<StorySeverity, Tone> = { overdue: "bad", missed: "bad", late: "warn", clear: "good" };
const CLAUSES = ["overdue", "late", "missed", "waiting"] as const;
const PART_JOIN = " · ";
const NO_BULLETS = 0;

export function StoryLineSkeleton() {
  return (
    <section aria-busy="true" className="space-y-3 rounded-xl border border-s-4 bg-card p-4">
      <Skeleton className="h-2.5 w-24" />
      <Skeleton className="h-5 w-[32rem] max-w-full" />
      <div className="space-y-2 pt-1">
        <Skeleton className="h-4 w-[34rem] max-w-full" />
        <Skeleton className="h-4 w-[28rem] max-w-full" />
        <Skeleton className="h-4 w-[24rem] max-w-full" />
      </div>
    </section>
  );
}

interface BulletProps {
  icon: LucideIcon;
  tone: Tone;
  label: string;
  onClick: () => void;
  children: ReactNode;
}

function Bullet({ icon: Icon, tone, label, onClick, children }: BulletProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ms-1.5 grid w-full grid-cols-[16px_minmax(0,1fr)_14px] items-center gap-2 rounded-md px-1.5 py-1.5 text-start text-xs hover:bg-muted/60"
    >
      <Icon className={cn("size-4", TONE_TEXT[tone])} aria-hidden="true" />
      <span className="min-w-0">
        <span className="text-muted-foreground">{label}</span> {children}
      </span>
      <ChevronRight className="size-3.5 text-muted-foreground/60 rtl:rotate-180" aria-hidden="true" />
    </button>
  );
}

type StoryT = ReturnType<typeof useTranslations>;

/** The worst store's trouble in words: overdue (with the oldest), else missed and done late. */
function slipParts(counts: ReviewRow["counts"], t: StoryT, oldest: string | null): string[] {
  if (counts.overdue > 0) return [[t("worstOverdue", { n: counts.overdue }), oldest].filter(Boolean).join(", ")];
  const missed = counts.missed > 0 ? t("worstMissed", { n: counts.missed }) : null;
  const late = counts.late_done > 0 ? t("worstLate", { n: counts.late_done }) : null;
  return [missed, late].filter((part): part is string => part !== null);
}

/** "Worst: 03795-00012 Kingsway · 11 overdue, oldest since 08:45 · behind 6 of the last 7 days". */
function WorstBullet({ row, tone, today, onOpen }: { row: ReviewRow; tone: Tone; today: string; onOpen: () => void }) {
  const t = useTranslations("perfectDayReview.story");
  const since = useSinceText();
  const { counts } = row;
  const oldest = row.oldestOverdueAt ? t("worstOldest", { since: since(row.oldestOverdueAt, today) }) : null;
  const slip = slipParts(counts, t, oldest).join(PART_JOIN);
  const behind = row.days && row.behind > 1 ? t("worstBehind", { n: row.behind, total: row.days.length }) : null;
  const parts = [[row.title, row.subtitle].filter(Boolean).join(" "), slip, behind].filter(Boolean);
  return (
    <Bullet icon={Store} tone={tone} label={t("worstLabel")} onClick={onOpen}>
      {parts.join(PART_JOIN)}
    </Bullet>
  );
}

function PatternBullet({ pattern, onOpen }: { pattern: Pattern; onOpen: () => void }) {
  const t = useTranslations("perfectDayReview.story");
  const text = t(pattern.overdue ? "patternOverdue" : "patternSlip", { task: pattern.name, stores: pattern.stores, n: pattern.n });
  return (
    <Bullet icon={Repeat} tone="warn" label={t("patternLabel")} onClick={onOpen}>
      {text}
    </Bullet>
  );
}

type TrendKind = "none" | "down" | "up" | "same";

const TREND: Record<TrendKind, { icon: LucideIcon; tone: Tone; message: string }> = {
  none: { icon: Minus, tone: "muted", message: "trendNone" },
  down: { icon: TrendingDown, tone: "bad", message: "trendDown" },
  up: { icon: TrendingUp, tone: "good", message: "trendUp" },
  same: { icon: Minus, tone: "muted", message: "trendSame" },
};

function trendKind(points: number | null): TrendKind {
  if (points === null) return "none";
  if (points === 0) return "same";
  return points < 0 ? "down" : "up";
}

/** "Trend: 89% on time so far, 5 points under the last 7 days". */
function TrendBullet({ trend, baselineDays, words, onOpen }: { trend: NonNullable<ReviewStory["trend"]>; baselineDays: number; words: string; onOpen: () => void }) {
  const t = useTranslations("perfectDayReview.story");
  const baseline = t(baselineDays === BASELINE_WEEK_DAYS ? "baselineWeek" : "baselinePrevious");
  const { icon, tone, message } = TREND[trendKind(trend.points)];
  const text = t(message, { percent: trend.percent ?? 0, period: words, n: Math.abs(trend.points ?? 0), baseline });
  return (
    <Bullet icon={icon} tone={tone} label={t("trendLabel")} onClick={onOpen}>
      {text}
    </Bullet>
  );
}

interface StoryLineProps {
  story: ReviewStory;
  /** "Today so far", or the period's name when it is over. */
  label: string;
  /** "so far" for a live range, else the period in a sentence ("last week"). */
  words: string;
  baselineDays: number;
  /** The calendar day of the server clock. */
  today: string;
  onOpenStore: (store: string) => void;
  onOpenPattern: (pattern: Pattern) => void;
  /** The trend is about every store: it takes the reader to the table. */
  onShowTable: () => void;
}

/** The sentence after the headline: the worst things first, "31 tasks are overdue and still open; 16 were done late." */
function useDetail(story: ReviewStory): string {
  const t = useTranslations("perfectDayReview.story");
  const { totals } = story;
  const counts = { overdue: totals.overdue, late: totals.late_done, missed: totals.missed, waiting: totals.waiting };
  const active = CLAUSES.filter((key) => counts[key] > 0);
  const clauses = active.map((key, index) => t(index === 0 ? `lead.${key}` : `then.${key}`, { n: counts[key] }));
  return clauses.length > 0 ? `${clauses.join(t("joiner"))}${t("end")}` : "";
}

export function StoryLine({ story, label, words, baselineDays, today, onOpenStore, onOpenPattern, onShowTable }: StoryLineProps) {
  const t = useTranslations("perfectDayReview.story");
  const detail = useDetail(story);
  const tone = SEVERITY_TONE[story.severity];
  const { worst, pattern, trend, totals } = story;
  const clear = story.severity === "clear";
  const bulletCount = [worst, pattern, trend].filter(Boolean).length;

  return (
    <section
      role="status"
      aria-live="polite"
      className={cn("grid gap-x-4 gap-y-2.5 rounded-xl border border-s-2 bg-card p-4 md:grid-cols-[minmax(0,1fr)_auto]", TONE_BORDER_START[tone], TONE_FRAME[tone], TONE_WASH[tone], clear && TONE_FRAME.good, REVIEW_ENTER)}
    >
      <div className="min-w-0">
        <div className={cn(LABEL, "mb-1.5")}>{label}</div>
        {clear ? (
          <>
            <h2 className="font-heading text-base font-semibold leading-snug">{t("clear", { total: story.stores, period: words })}</h2>
            <p className="mt-1 text-xs tabular-nums text-muted-foreground">
              {t("clearDetail", { onTime: totals.on_time, overdue: totals.overdue, late: totals.late_done, missed: totals.missed })}
            </p>
          </>
        ) : (
          <h2 className="font-heading text-base font-semibold leading-snug">
            <span className={cn("tabular-nums", TONE_TEXT[tone])}>{t("needLook", { n: story.needLook, total: story.stores })}</span> {detail}
          </h2>
        )}
        {bulletCount > NO_BULLETS && (
          <div className="mt-2.5 flex flex-col gap-0.5">
            {worst && <WorstBullet row={worst} tone={tone} today={today} onOpen={() => onOpenStore(worst.id)} />}
            {pattern && <PatternBullet pattern={pattern} onOpen={() => onOpenPattern(pattern)} />}
            {trend && <TrendBullet trend={trend} baselineDays={baselineDays} words={words} onOpen={onShowTable} />}
          </div>
        )}
      </div>
      {worst && (
        <Button size="sm" className="shrink-0 gap-1.5 self-start" onClick={() => onOpenStore(worst.id)}>
          {t("open")}
          <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden="true" />
        </Button>
      )}
      {clear && <CircleCheck className={cn("hidden size-8 self-center md:block", TONE_TEXT.good)} aria-hidden="true" />}
    </section>
  );
}
