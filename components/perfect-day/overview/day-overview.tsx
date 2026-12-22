"use client";

import { useMemo } from "react";
import { ArrowRight, RotateCcw, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { CleaningDay } from "@/lib/perfect-day/cleaning";
import { buildDayStory, type DayStory } from "@/lib/perfect-day/day-story";
import { ACTION_ICON } from "@/lib/perfect-day/icons";
import { cn } from "@/lib/utils";
import type { TaskCategory, TaskInstance } from "@/types/perfect-day.types";
import { LeaveTaskButton } from "../leave-task/leave-task-button";
import { NicknameBadge, type NicknameBadgeProps } from "../nickname";
import { SegmentBar } from "./day-bar";
import { BORDER_CLASS, type OverviewState } from "./right-now";
import { TONES } from "@/lib/perfect-day/palette";

const ReportIcon = ACTION_ICON.report;

export interface DayOverviewProps {
  tasks: TaskInstance[];
  now: Date;
  state: OverviewState;
  onRetry: () => void;
  /** The area the list is filtered to; null = all. */
  area: TaskCategory | null;
  onAreaChange: (area: TaskCategory | null) => void;
  onOpenTask: (id: number) => void;
  /** The day's AuditApp cleaning tasks, when the viewer may see them: they count like any task. */
  cleaning?: CleaningDay;
  /** The day's nickname; left out while there is none. */
  nickname?: Omit<NicknameBadgeProps, "size">;
}

export function useDayStory(tasks: TaskInstance[], now: Date, cleaning: CleaningDay | undefined): DayStory {
  const nowMs = now.getTime();
  return useMemo(() => buildDayStory(tasks, nowMs, cleaning), [tasks, nowMs, cleaning]);
}

/** What the panel card says first: "10 late", "On track", "All done", "No tasks today". */
function useMiniHeadline(story: DayStory): { text: string; alert: boolean } {
  const t = useTranslations("perfectDay.overview.mini");
  const { headline } = story;
  const byKind = {
    late: { text: t("late", { count: story.counts.late }), alert: true },
    onTrack: { text: t("onTrack"), alert: false },
    allDone: { text: t("allDone"), alert: false },
    empty: { text: t("empty"), alert: false },
  };
  return byKind[headline.kind];
}

export interface DayOverviewMiniProps extends DayOverviewProps {
  /** Opens "Something happened". */
  onSomethingHappened: () => void;
  /** Opens "Leave a task"; the button is left out when there is no store to leave it at. */
  onLeaveTask?: () => void;
}

/** The small card on top of the Screens panel: counts, the bar, the one button, and "Something happened". */
export function DayOverviewMini({ tasks, now, state, onRetry, onOpenTask, onSomethingHappened, onLeaveTask, cleaning, nickname }: DayOverviewMiniProps) {
  const t = useTranslations("perfectDay.overview");
  const story = useDayStory(tasks, now, cleaning);
  const headline = useMiniHeadline(story);
  const { target } = story;
  const alertLate = target?.kind === "late";
  const frame = cn("flex flex-col gap-2 rounded-xl border border-s-2 border-border bg-card p-2.5", state === "ready" ? BORDER_CLASS[story.headline.kind] : "border-s-border");

  if (state === "loading") {
    return (
      <div aria-hidden="true" aria-busy="true" className={frame}>
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-1 w-full rounded-full" />
        <Skeleton className="h-6 w-40" />
      </div>
    );
  }

  if (state === "error") {
    return (
      <div role="alert" className={cn(frame, "flex-row items-center gap-2 text-xs text-muted-foreground")}>
        <span>{t("error.title")}</span>
        <Button type="button" variant="outline" size="xs" className="ms-auto gap-1" onClick={onRetry}>
          <RotateCcw aria-hidden="true" />
          {t("error.retry")}
        </Button>
      </div>
    );
  }

  return (
    <div className={frame}>
      {nickname && <NicknameBadge {...nickname} size="sm" />}
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {headline.alert && <TriangleAlert className={`size-3.5 ${TONES.late.text}`} aria-hidden="true" />}
        <b className="text-[13px] font-semibold">{headline.text}</b>
        {story.why.nextHour > 0 && <span className="text-[11.5px] text-muted-foreground">{t("mini.nextHour", { count: story.why.nextHour })}</span>}
        <span className="ms-auto text-[11px] tabular-nums text-muted-foreground">{t("legend.ratio", { done: story.done, total: story.total })}</span>
      </div>
      {story.total > 0 && <SegmentBar counts={story.counts} thin />}
      <div className="flex flex-wrap items-center gap-1.5">
        {target && (
          <Button type="button" size="xs" variant={alertLate ? "default" : "outline"} onClick={() => onOpenTask(target.task.id)}>
            <ArrowRight className="rtl:rotate-180" aria-hidden="true" />
            {t(alertLate ? "open.late" : "open.next")}
          </Button>
        )}
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          <Button type="button" size="xs" variant="outline" onClick={onSomethingHappened}>
            <ReportIcon aria-hidden="true" />
            {t("somethingHappened")}
          </Button>
          {onLeaveTask && <LeaveTaskButton placement="panel" onClick={onLeaveTask} />}
        </div>
      </div>
    </div>
  );
}
