"use client";

import { useTranslations } from "next-intl";
import { CalendarClock, CalendarX2, Camera, Clock, Repeat, Weight } from "lucide-react";
import { cn } from "@/lib/utils";
import { safeTaskHref } from "@/lib/cleaning/task-link";
import type { StoreTask } from "@/types/cleaning.types";
import { formatDate } from "./cleaning-ui";
import { TaskLinkCard } from "./task-link-button";

/*
 * What a task IS — one place for the facts both task sheets show: the head-office
 * sheet (`task-detail-sheet.tsx`, adds its store list + Edit/Delete) and the
 * store's sheet opened from a Due row (`due-task-sheet.tsx`, read-only, no store
 * list). Takes the common subset, so a `CleaningTask` fits as well as a `StoreTask`.
 *
 * Layout (redesigned 2026-12-17, "so bad ui/ux"): the description first, the
 * how-to link as a card right under it (the thing a manager came for), then two
 * quiet grouped lists — "Schedule" and "What it takes" — as label ⟷ value rows,
 * not a grid of small tiles. Neutral colours; shape and weight do the work.
 *
 * Rules kept here, once: an hourly task shows its interval (no deadline), every
 * other one its "Finish by"; weekday chips are 1–7 = Monday–Sunday.
 */

export type TaskFactsData = Pick<
  StoreTask,
  | "id"
  | "description"
  | "link"
  | "weight"
  | "photoRequired"
  | "frequency"
  | "interval"
  | "weekDays"
  | "intervalHours"
  | "startsAt"
  | "endsAt"
  | "dueTime"
>;

/** A titled group: a small heading over one bordered card of divided rows. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="px-1 text-xs font-semibold text-muted-foreground">{title}</h3>
      <div className="divide-y overflow-hidden rounded-xl border bg-card">{children}</div>
    </section>
  );
}

/** One fact: label (with its icon) on the start side, value on the end side. */
function Row({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
      <span className="flex shrink-0 items-center gap-2 text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">
        {icon}
        {label}
      </span>
      <span className="min-w-0 text-end font-medium">{children}</span>
    </div>
  );
}

/** The quiet "Task #58" line for the foot of a sheet. */
export function TaskIdLine({ id }: { id: number }) {
  const t = useTranslations("cleaningChart.taskDetail");
  return <p className="text-xs tabular-nums text-muted-foreground">{t("taskNumber", { id })}</p>;
}

export function TaskFacts({ task }: { task: TaskFactsData }) {
  const t = useTranslations("cleaningChart.taskDetail");
  const tFreq = useTranslations("cleaningChart.frequency");
  const tWeekday = useTranslations("cleaningChart.weekday");
  const hourly = task.frequency === "hourly";
  const showDays = task.frequency === "weekly" && !!task.weekDays && task.weekDays.length > 0;

  return (
    <div className="space-y-6">
      {task.description && (
        <p className="text-sm leading-relaxed text-foreground/80">{task.description}</p>
      )}

      {safeTaskHref(task.link) && <TaskLinkCard link={task.link} />}

      <Group title={t("sectionSchedule")}>
        <Row icon={<Repeat />} label={t("frequency")}>
          {tFreq(task.frequency)}
          {task.interval && task.interval > 1 && (
            <span className="ms-1 font-normal text-muted-foreground">
              {t("every", { interval: task.interval })}
            </span>
          )}
        </Row>

        {showDays && (
          <div className="flex flex-wrap gap-1.5 px-4 py-3">
            {[1, 2, 3, 4, 5, 6, 7].map((d) => {
              const on = task.weekDays?.includes(d);
              return (
                <span
                  key={d}
                  aria-label={tWeekday(String(d))}
                  className={cn(
                    "min-w-11 rounded-md border px-2 py-1 text-center text-xs font-medium",
                    on
                      ? "border-primary bg-primary text-primary-foreground"
                      : "text-muted-foreground/60"
                  )}
                >
                  {tWeekday(String(d))}
                </span>
              );
            })}
          </div>
        )}

        {hourly ? (
          <Row icon={<Clock />} label={t("interval")}>
            {task.intervalHours ? t("everyHours", { hours: task.intervalHours }) : "—"}
          </Row>
        ) : (
          task.dueTime && (
            <Row icon={<Clock />} label={t("dueTime")}>
              <span className="tabular-nums">{task.dueTime}</span>
            </Row>
          )
        )}

        <Row icon={<CalendarClock />} label={t("startsOn")}>
          <span className="tabular-nums">{formatDate(task.startsAt)}</span>
        </Row>

        <Row icon={<CalendarX2 />} label={t("endsOn")}>
          {task.endsAt ? (
            <span className="tabular-nums">{formatDate(task.endsAt)}</span>
          ) : (
            <span className="font-normal text-muted-foreground">{t("repeatsForever")}</span>
          )}
        </Row>
      </Group>

      <Group title={t("sectionRules")}>
        <Row icon={<Camera />} label={t("proof")}>
          {task.photoRequired ? t("photoRequired") : t("photoOptional")}
        </Row>
        <Row icon={<Weight />} label={t("weight")}>
          <span className="tabular-nums">{task.weight ?? "—"}</span>
        </Row>
      </Group>
    </div>
  );
}
