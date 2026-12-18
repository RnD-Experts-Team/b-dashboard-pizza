"use client";

import { Fragment, type ReactNode } from "react";
import { ArrowRight, CloudOff, RotateCcw, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { taskLabel, type DayStory, type Headline } from "@/lib/perfect-day/day-story";
import { PLACE_ICON } from "@/lib/perfect-day/icons";
import { useDurationText } from "../use-when-text";
import { DayLegend, SegmentBar } from "./day-bar";
import { useAreaName } from "./use-area-name";
import { useTargetWhen } from "./use-target-text";
import { TONES } from "@/lib/perfect-day/palette";

export type OverviewState = "loading" | "error" | "ready";

const AllDoneIcon = PLACE_ICON.allDone;

const bold = (chunks: ReactNode): ReactNode => <b className="font-semibold text-foreground">{chunks}</b>;

/** The card says how the day is going, V1-style (start accent, tinted border, soft wash): rose while something is late, emerald when all is done. */
export const BORDER_CLASS: Record<Headline["kind"], string> = {
  late: `${TONES.late.accent} ${TONES.late.frame} ${TONES.late.wash}`,
  onTrack: `${TONES.next.accent} ${TONES.next.frame} ${TONES.next.wash}`,
  allDone: `${TONES.done.accent} ${TONES.done.frame} ${TONES.done.wash}`,
  empty: "border-s-border",
};

/** The "why" sentences under the headline, as ReactNodes the card lays out in a paragraph. */
function useWhy(story: DayStory): ReactNode[] {
  const t = useTranslations("perfectDay.overview.why");
  const areaName = useAreaName();
  const duration = useDurationText();
  const targetWhen = useTargetWhen();
  const { why } = story;
  const present = (nodes: Array<ReactNode | false | null | undefined>): ReactNode[] => nodes.filter((node): node is ReactNode => !!node);

  const byKind: Record<Headline["kind"], () => ReactNode[]> = {
    late: () =>
      present([
        why.behind && t.rich("behind", { b: bold, area: areaName(why.behind.category), late: why.behind.late, total: why.behind.total }),
        why.oldest && t.rich("oldest", { b: bold, name: taskLabel(why.oldest.task), age: duration(why.oldest.minutes) }),
        why.lastFinished && t("lastFinished", { time: why.lastFinished }),
        why.nextHour > 0 && t.rich("nextHour", { b: bold, count: why.nextHour }),
      ]),
    onTrack: () =>
      present([
        why.next && t.rich("next", { b: bold, name: taskLabel(why.next.task), when: targetWhen(why.next) }),
        why.nextHour > 0 && t("hourCount", { count: why.nextHour }),
      ]),
    allDone: () => [
      [
        t.rich("allDone", { b: bold, done: story.done, total: story.total }),
        why.doneLate > 0 ? t("doneLate", { count: why.doneLate }) : null,
        why.reports > 0 ? t("reports", { count: why.reports }) : null,
      ]
        .filter(Boolean)
        .map((part, index) => <Fragment key={index}>{index > 0 ? " · " : null}{part}</Fragment>),
    ],
    empty: () => [],
  };
  return byKind[story.headline.kind]();
}

function useHeadline(story: DayStory): string {
  const t = useTranslations("perfectDay.overview.headline");
  const areaName = useAreaName();
  const locale = useLocale();
  const { headline } = story;
  const byKind: Record<Headline["kind"], () => string> = {
    late: () =>
      headline.kind === "late" && headline.area
        ? t("lateMostly", { count: headline.late, area: areaName(headline.area).toLocaleLowerCase(locale) })
        : t("late", { count: story.counts.late }),
    onTrack: () => t("onTrack"),
    allDone: () => t("allDone"),
    empty: () => t("empty"),
  };
  return byKind[headline.kind]();
}

/** The skeleton in the final shape: headline, two lines, the bar, the button. */
export function RightNowSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2.5 p-3.5">
      <Skeleton className="h-5 w-4/5" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-2/3" />
      <Skeleton className="mt-1 h-1.5 w-full rounded-full" />
      <Skeleton className="mt-1 h-8 w-44" />
    </div>
  );
}

/** "Couldn't load · Retry": quiet, in the card's own place. */
export function RightNowError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("perfectDay.overview.error");
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-2 p-5 text-center">
      <CloudOff className="size-4 text-muted-foreground" aria-hidden="true" />
      <p className="text-xs text-muted-foreground">{t("title")}</p>
      <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={onRetry}>
        <RotateCcw className="size-3" aria-hidden="true" />
        {t("retry")}
      </Button>
    </div>
  );
}

interface RightNowBodyProps {
  story: DayStory;
  onOpenTask: (id: number) => void;
}

/** Right now: the day in one sentence, why, the bar, and the one button. */
export function RightNowBody({ story, onOpenTask }: RightNowBodyProps) {
  const t = useTranslations("perfectDay.overview");
  const targetWhen = useTargetWhen();
  const headline = useHeadline(story);
  const why = useWhy(story);
  const { target } = story;
  const kind = story.headline.kind;
  const alertLate = target?.kind === "late";

  return (
    <div className="flex flex-col gap-2.5 p-3.5">
      <h3 className="flex items-start gap-2 font-heading text-base font-semibold leading-snug">
        {kind === "late" && <TriangleAlert className={`mt-0.5 size-4 shrink-0 ${TONES.late.text}`} aria-hidden="true" />}
        {kind === "allDone" && <AllDoneIcon className={`mt-0.5 size-4 shrink-0 ${TONES.done.text}`} aria-hidden="true" />}
        {headline}
      </h3>
      {why.length > 0 && (
        <p className="text-xs leading-snug text-muted-foreground">
          {why.map((part, index) => (
            <Fragment key={index}>
              {index > 0 ? " " : null}
              {part}
            </Fragment>
          ))}
        </p>
      )}
      {story.total > 0 && (
        <div className="space-y-1.5">
          <SegmentBar counts={story.counts} />
          <DayLegend counts={story.counts} total={story.total} />
        </div>
      )}
      {target && (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 pt-1">
          <Button type="button" size="sm" variant={alertLate ? "default" : "outline"} className="h-8 gap-1.5 text-xs" onClick={() => onOpenTask(target.task.id)}>
            <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden="true" />
            {t(alertLate ? "open.late" : "open.next")}
          </Button>
          <span className="min-w-0 text-[11px] tabular-nums text-muted-foreground">{t("targetLine", { name: taskLabel(target.task), when: targetWhen(target) })}</span>
        </div>
      )}
    </div>
  );
}
