"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { TaskRow } from "@/components/perfect-day/task-row";
import { ACTION_ICON } from "@/lib/perfect-day/icons";
import { displayStatus } from "@/lib/perfect-day/status";
import type { ReportItTemplate, TaskInstance } from "@/types/perfect-day.types";

const AgainIcon = ACTION_ICON.reopen;

interface ReportedTodayProps {
  /** Today's live reports, newest first. */
  reports: TaskInstance[];
  reportIt: ReportItTemplate[];
  narrow: boolean;
  nowMs: number;
  /** "Report again": look at this template's card. */
  onAgain: (templateId: number) => void;
}

interface RowProps {
  task: TaskInstance;
  now: Date;
  narrow: boolean;
  canAgain: boolean;
  onAgain: () => void;
}

/** One report filed today in the shared row, plus "Report again" under a rejected one. */
function ReportedRow({ task, now, narrow, canAgain, onAgain }: RowProps) {
  const t = useTranslations("perfectDay.happened");
  const rejected = displayStatus(task, now.getTime()) === "rejected";
  return (
    <li>
      <TaskRow task={task} now={now} narrow={narrow} />
      {rejected && canAgain && (
        <div className="flex justify-end px-3 pb-2">
          <Button type="button" variant="outline" size="sm" className="h-6 gap-1 px-2 text-[11px]" onClick={onAgain}>
            <AgainIcon className="size-3" aria-hidden="true" />
            {t("reportAgain")}
          </Button>
        </div>
      )}
    </li>
  );
}

/** "Reported today": the day's reports of this store, so nobody files twice. */
export function ReportedToday({ reports, reportIt, narrow, nowMs, onAgain }: ReportedTodayProps) {
  const t = useTranslations("perfectDay.happened");
  if (reports.length === 0) {
    return <p className="rounded-xl border border-dashed border-border px-3 py-10 text-center text-xs text-muted-foreground">{t("todayEmpty")}</p>;
  }
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <ul className="divide-y divide-border">
        {reports.map((task) => (
          <ReportedRow
            key={task.id}
            task={task}
            now={new Date(nowMs)}
            narrow={narrow}
            canAgain={reportIt.some((template) => template.id === task.template.id)}
            onAgain={() => onAgain(task.template.id)}
          />
        ))}
      </ul>
    </section>
  );
}
