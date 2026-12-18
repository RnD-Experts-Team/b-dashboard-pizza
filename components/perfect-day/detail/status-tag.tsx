"use client";

import { useTranslations } from "next-intl";
import { STATUS_ICON } from "@/lib/perfect-day/icons";
import { STATUS_TONE, TONES, type Tone } from "@/lib/perfect-day/palette";
import { lateSinceMs, minutesSince, minutesUntil } from "@/lib/perfect-day/row-facts";
import { timeMs } from "@/lib/perfect-day/status";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { DisplayStatus, TaskInstance } from "@/types/perfect-day.types";
import { useDurationText } from "../use-when-text";

export type { Tone } from "@/lib/perfect-day/palette";

/** The tone each status wears (lib/perfect-day/palette.ts): soft V1 tints, never solid slabs. */
export const TONE_OF: Record<DisplayStatus, Tone> = STATUS_TONE;

/** The colour a task wears: a task finished late reads amber, it is done but not on time. */
export function statusTone(task: TaskInstance, status: DisplayStatus): Tone {
  return status === "done" && task.was_late ? "due" : TONE_OF[status];
}

/** A quiet tag is an outline; every other tone is its tint. */
const tagClass = (tone: Tone): string => (tone === "quiet" ? "border border-border text-muted-foreground" : TONES[tone].tag);

interface StatusTagProps {
  task: TaskInstance;
  status: DisplayStatus;
  nowMs: number;
}

/** "Late 3h 58m", "Due 13m ago", "Due in 8m", "Done 12:58 · 58m late", or the plain status. */
export function StatusTag({ task, status, nowMs }: StatusTagProps) {
  const t = useTranslations("perfectDay.detail.tag");
  const tStatus = useTranslations("perfectDay.status");
  const duration = useDurationText();
  const Icon = STATUS_ICON[status];
  const due = timeMs(task.due_at);
  const finished = timeMs(task.completed_at);
  const lateSince = lateSinceMs(task);

  const textOf: Record<DisplayStatus, () => string> = {
    late: () => t("late", { duration: duration(lateSince === null ? 0 : minutesSince(lateSince, nowMs)) }),
    due: () => t("due", { duration: duration(due === null ? 0 : minutesSince(due, nowMs)) }),
    soon: () => t("soon", { duration: duration(due === null ? 0 : minutesUntil(due, nowMs)) }),
    done: () => {
      const time = clockTime(task.completed_at);
      const minutes = due !== null && finished !== null ? minutesSince(due, finished) : 0;
      return task.was_late ? t("doneLate", { time, duration: duration(minutes) }) : t("done", { time });
    },
    upcoming: () => tStatus("upcoming"),
    open: () => tStatus("open"),
    skipped: () => tStatus("skipped"),
    missed: () => tStatus("missed"),
    cancelled: () => tStatus("cancelled"),
    waiting_approval: () => tStatus("waiting_approval"),
    rejected: () => tStatus("rejected"),
  };
  const tone = statusTone(task, status);

  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums", tagClass(tone))}>
      <Icon className="size-3" aria-hidden="true" />
      {textOf[status]()}
    </span>
  );
}
