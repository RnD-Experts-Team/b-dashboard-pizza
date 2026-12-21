"use client";

import type { ReactNode } from "react";
import { UserRound, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { CATEGORY_ICON, templateIcon } from "@/lib/perfect-day/icons";
import { taskName } from "@/lib/perfect-day/task-name";
import { TONES, areaColors } from "@/lib/perfect-day/palette";
import { cn } from "@/lib/utils";
import type { DisplayStatus, TaskCategory, TaskInstance } from "@/types/perfect-day.types";
import { AreaTile } from "../area-tile";
import { LatelyAtStore } from "./lately-at-store";
import { LeftNote } from "./left-note";
import { LimitCheckLine } from "./limit-check-line";
import { StatusTag, statusTone, type Tone } from "./status-tag";
import { TaskTimeline } from "./task-timeline";

/** Progress bar scale. */
const PERCENT = 100;

/** "2 of 5 steps" beside a short bar. */
function StepsMeter({ done, total }: { done: number; total: number }) {
  const t = useTranslations("perfectDay.detail");
  const label = t("progress", { done, total });
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground">
      <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-foreground/60 transition-[width] motion-reduce:transition-none" style={{ width: `${(done / total) * PERCENT}%` }} />
      </span>
      {label}
    </span>
  );
}

interface HeaderFrameProps {
  tone: Tone;
  /** The task's area: its tile wears the area's Dashboard V1 colour. */
  area: TaskCategory;
  icon: LucideIcon;
  /** Area and who it is for, in small capitals over the name. */
  kicker: string;
  title: string;
  /** Who the task is about, under the name. */
  subject?: string | null;
  /** Where it stands: the status, the steps, who finished it. */
  facts: ReactNode;
  /** Lines under the frame's top part, each with a divider above. */
  children?: ReactNode;
}

/**
 * The frame every opened task starts with, a cleaning task too: one look says what it is and where it stands.
 * The status tints the frame (a soft band, a faint wash, the border); the tile wears the area's colour.
 */
export function HeaderFrame({ tone, area, icon, kicker, title, subject, facts, children }: HeaderFrameProps) {
  const colors = TONES[tone];
  return (
    <section aria-label={title} className={cn("overflow-hidden rounded-xl border bg-card", colors.frame)}>
      <div aria-hidden="true" className={cn("h-1", colors.band)} />
      <div className={cn("space-y-2.5 p-3", colors.wash)}>
        <div className="flex items-start gap-3">
          <AreaTile area={area} icon={icon} size="lg" />
          <div className="min-w-0 flex-1">
            <p className={cn("truncate text-[10px] font-semibold uppercase tracking-wider", areaColors(area).text)} title={kicker}>
              {kicker}
            </p>
            <h3 className="break-words font-heading text-[15px] font-semibold leading-snug">{title}</h3>
            {subject && (
              <p className="mt-0.5 inline-flex max-w-full items-center gap-1 text-xs">
                <UserRound className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 break-words">{subject}</span>
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">{facts}</div>
      </div>
      {children}
    </section>
  );
}

interface TaskHeaderProps {
  task: TaskInstance;
  status: DisplayStatus;
  now: Date;
  steps: { done: number; total: number };
  /** The Screens panel: no "Lately at this store" line, the panel is the task itself. */
  narrow?: boolean;
}

/**
 * The task at a glance, in one frame: a band and an icon in its colour, area and who it is for, the name, who it is about;
 * then where it stands (late by, steps done, who finished it); then its day as a timeline and, on the page, the last seven days.
 */
export function TaskHeader({ task, status, now, steps, narrow = false }: TaskHeaderProps) {
  const t = useTranslations("perfectDay.detail");
  const tArea = useTranslations("perfectDayAdmin.category");
  const locale = useLocale();
  const roles = task.template.roles ?? [];
  const kicker = [tArea(task.template.category), ...(roles.length > 0 ? [new Intl.ListFormat(locale, { style: "short", type: "unit" }).format(roles)] : [])].join(" · ");
  const outcomes: Array<[boolean, string]> = [
    [status === "done" && !!task.completed_by, t("doneBy", { name: task.completed_by?.name ?? "" })],
    [status === "skipped" && !!task.skip_reason, t("skippedBecause", { reason: task.skip_reason ?? "" })],
    [status === "cancelled" && !!task.cancel_reason, task.cancel_reason ?? ""],
  ];
  const outcome = outcomes.find(([applies]) => applies)?.[1] ?? null;

  return (
    <HeaderFrame
      tone={statusTone(task, status)}
      area={task.template.category}
      icon={templateIcon(task.template.icon) ?? CATEGORY_ICON[task.template.category]}
      kicker={kicker}
      title={taskName(task)}
      subject={task.subject_name}
      facts={
        <>
          <StatusTag task={task} status={status} nowMs={now.getTime()} />
          {steps.total > 1 && <StepsMeter done={steps.done} total={steps.total} />}
          {outcome && <span className="min-w-0 break-words text-[11px] text-muted-foreground">{outcome}</span>}
        </>
      }
    >
      <LeftNote task={task} />
      <LimitCheckLine task={task} />
      <div className="border-t border-border/60 bg-muted/20 px-3 py-2">
        <TaskTimeline task={task} now={now} />
      </div>
      {!narrow && <LatelyAtStore task={task} now={now} />}
    </HeaderFrame>
  );
}
