"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { TaskDetail } from "@/components/perfect-day/task-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { SheetTitle } from "@/components/ui/sheet";
import { useTaskDetailLoad } from "@/lib/hooks/use-task-history";
import { displayStatus } from "@/lib/perfect-day/status";
import type { ReviewView } from "@/lib/perfect-day/review";
import { formatDateOnly } from "@/lib/utils/date-display";
import type { TaskInstance } from "@/types/perfect-day.types";
import { TimelineStrip } from "./timeline-strip";

type TaskViewState = Extract<ReviewView, { kind: "task" }>;

/** Stands in for the person's name while the sentence is split around it. */
const NAME_MARK = "\u0001";
const TASK_DAY = "EEE, MMM d";
const NO_TASK = (): void => undefined;

export function TaskHeading({ view }: { view: TaskViewState }) {
  return (
    <div className="pe-8">
      <SheetTitle className="text-base">{view.name}</SheetTitle>
    </div>
  );
}

/** "by Ahmad K.", where the name opens the person view. */
function ByLine({ name, onOpen }: { name: string; onOpen: () => void }) {
  const t = useTranslations("perfectDayReview.task");
  const [before, after] = t("by", { name: NAME_MARK }).split(NAME_MARK);
  return (
    <>
      {before}
      <button type="button" onClick={onOpen} className="font-medium text-foreground underline-offset-2 hover:underline">
        {name}
      </button>
      {after}
    </>
  );
}

function TaskBodyLoaded({ task, onPush }: { task: TaskInstance; onPush: (view: ReviewView) => void }) {
  const t = useTranslations("perfectDayReview.task");
  const router = useRouter();
  const locale = useLocale();
  const [nowMs] = useState(() => Date.now());
  const by = task.completed_by;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          {formatDateOnly(task.business_date, TASK_DAY)} · {task.store_id}
          {by && (
            <>
              {" · "}
              <ByLine name={by.name} onOpen={() => onPush({ kind: "person", userId: by.id, name: by.name })} />
            </>
          )}
        </p>
        {task.subject_employee_id !== null && (
          <button
            type="button"
            onClick={() =>
              router.push(`/${locale}/dashboard/employee-profile?storeId=${encodeURIComponent(task.store_id)}&employeeId=${task.subject_employee_id}`)
            }
            className="text-xs font-medium text-foreground underline-offset-2 hover:underline"
          >
            {t("employeeProfile")}
          </button>
        )}
      </div>
      <TimelineStrip task={task} nowMs={nowMs} />
      {/* The step cards show "Changed N×" and open the step history themselves. */}
      <TaskDetail task={task} status={displayStatus(task, nowMs)} nowMs={nowMs} readOnly compact onOpenTask={NO_TASK} />
    </div>
  );
}

/** The task with its steps and proofs, read only, under its timeline. */
export function TaskBody({ view, onPush }: { view: TaskViewState; onPush: (view: ReviewView) => void }) {
  const t = useTranslations("perfectDayReview");
  const { task, error } = useTaskDetailLoad(view.store, view.id);
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t("error")}
        </p>
      )}
      {!error && !task && <Skeleton className="h-40 w-full" aria-busy="true" />}
      {task && <TaskBodyLoaded task={task} onPush={onPush} />}
    </>
  );
}
