"use client";

import { useTranslations } from "next-intl";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import { AreasList } from "./areas-list";
import { NicknameBadge } from "../nickname";
import { useDayStory, type DayOverviewProps } from "./day-overview";
import { BORDER_CLASS, RightNowBody, RightNowError, RightNowSkeleton } from "./right-now";

/**
 * "How the day is going", the page's right pane while no task is open: the day in one sentence,
 * the bar and the one button, then, under a divider, the areas (a click filters the list). One
 * card that carries the loading and error states, so the pane does not jump.
 */
export function DayPanel({ tasks, now, state, onRetry, area, onAreaChange, onOpenTask, cleaning, nickname }: DayOverviewProps) {
  const t = useTranslations("perfectDay.overview");
  const story = useDayStory(tasks, now, cleaning);

  return (
    <section
      aria-label={t("panelTitle")}
      aria-busy={state === "loading"}
      className={cn("flex min-w-0 flex-col rounded-xl border border-border bg-card border-s-2", state === "ready" ? BORDER_CLASS[story.headline.kind] : "border-s-border")}
    >
      <div className="flex items-center gap-2 border-b border-border px-3.5 py-2">
        <h2 className="font-heading text-[13px] font-semibold">{t("panelTitle")}</h2>
        {state === "ready" && <span className="ms-auto text-[11px] tabular-nums text-muted-foreground">{t("asOf", { time: clockTime(now.toISOString()) })}</span>}
      </div>
      {state === "error" && <RightNowError onRetry={onRetry} />}
      {state === "loading" && <RightNowSkeleton />}
      {state === "ready" && nickname && (
        <div className="px-3.5 pt-3.5">
          <NicknameBadge {...nickname} />
        </div>
      )}
      {state === "ready" && <RightNowBody story={story} onOpenTask={onOpenTask} />}
      {state !== "error" && (
        <div className="border-t border-border">
          <AreasList areas={story.areas} state={state} area={area} onAreaChange={onAreaChange} />
        </div>
      )}
    </section>
  );
}
