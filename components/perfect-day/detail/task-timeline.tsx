"use client";

import { Fragment } from "react";
import { useTranslations } from "next-intl";
import { timeMs } from "@/lib/perfect-day/status";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { TaskInstance, TaskStatus } from "@/types/perfect-day.types";
import { TONES } from "@/lib/perfect-day/palette";

type PointKey = "appeared" | "due" | "late" | "now" | "done" | "skipped";
type Tone = "grey" | "amber" | "red" | "emerald";

interface Point {
  key: PointKey;
  atMs: number;
  tone: Tone;
}

const DOT_CLASS: Record<Tone, string> = {
  grey: "bg-muted-foreground/60",
  amber: TONES.due.fill,
  red: TONES.late.fill,
  emerald: TONES.done.fill,
};

/** The stretch after a point: the grace stretch (after Due) is amber, the late stretch (after Late) red. */
const LINE_AFTER: Record<PointKey, string> = {
  appeared: "bg-border",
  due: TONES.due.fill,
  late: TONES.late.fill,
  now: "bg-border",
  done: "bg-border",
  skipped: "bg-border",
};
/** A stretch that has not happened yet stays faint. */
const FUTURE_LINE = "bg-border/60";

const FINISHED: readonly TaskStatus[] = ["done", "waiting_approval", "rejected"];

/** The tone of the last point: where the task stands now. */
function nowTone(task: TaskInstance, nowMs: number): Tone {
  const late = timeMs(task.late_at);
  const due = timeMs(task.due_at);
  if (late !== null && nowMs >= late) return "red";
  return due !== null && nowMs >= due ? "amber" : "grey";
}

/** The last point: Now for an open task, Done (or Skipped) at its finish time, nothing for missed or cancelled. */
function endPoint(task: TaskInstance, nowMs: number): Point | null {
  const appears = timeMs(task.appears_at);
  const finished = timeMs(task.completed_at);
  if (FINISHED.includes(task.status) && finished !== null) return { key: "done", atMs: finished, tone: task.was_late ? "amber" : "emerald" };
  if (task.status === "skipped" && finished !== null) return { key: "skipped", atMs: finished, tone: "grey" };
  if (task.status !== "open" || (appears !== null && nowMs < appears)) return null;
  return { key: "now", atMs: nowMs, tone: nowTone(task, nowMs) };
}

/** Appeared → Due → Late (when the task has one) → Now / Done, in the order they happen. A finished task shows no stretch after its finish. */
function pointsOf(task: TaskInstance, nowMs: number): Point[] {
  const appears = timeMs(task.appears_at);
  const due = timeMs(task.due_at);
  const late = timeMs(task.late_at);
  const end = endPoint(task, nowMs);
  const planned: Array<Point | null> = [
    appears === null ? null : { key: "appeared", atMs: appears, tone: "grey" },
    due === null ? null : { key: "due", atMs: due, tone: "grey" },
    late === null ? null : { key: "late", atMs: late, tone: "amber" },
  ];
  const kept = planned.filter((point): point is Point => point !== null && (!end || end.key === "now" || point.atMs <= end.atMs));
  return [...kept, ...(end ? [end] : [])].sort((a, b) => a.atMs - b.atMs);
}

interface TaskTimelineProps {
  task: TaskInstance;
  now: Date;
}

/** The strip of a task's day: when it appeared, was due, turned late, and where it stands (or when it was done). */
export function TaskTimeline({ task, now }: TaskTimelineProps) {
  const t = useTranslations("perfectDay.detail.timeline");
  const nowMs = now.getTime();
  const points = pointsOf(task, nowMs);
  const finished = points.some((point) => point.key === "done" || point.key === "skipped");

  return (
    <ol className="flex items-start gap-1.5 text-[10.5px] tabular-nums text-muted-foreground" aria-label={t("title")}>
      {points.map((point, index) => {
        const next = points[index + 1];
        const future = !finished && point.atMs > nowMs;
        return (
          <Fragment key={point.key}>
            <li className="flex flex-col items-center gap-0.5 whitespace-nowrap">
              <i aria-hidden="true" className={cn("block size-2 rounded-full", future ? "bg-border" : DOT_CLASS[point.tone])} />
              <b className={cn("text-[11px] font-medium", future ? "text-muted-foreground" : "text-foreground")}>{clockTime(new Date(point.atMs).toISOString())}</b>
              <span>{t(point.key)}</span>
            </li>
            {next && <li aria-hidden="true" className={cn("mt-0.75 h-0.5 min-w-3 flex-1 rounded", future ? FUTURE_LINE : LINE_AFTER[point.key])} />}
          </Fragment>
        );
      })}
    </ol>
  );
}
