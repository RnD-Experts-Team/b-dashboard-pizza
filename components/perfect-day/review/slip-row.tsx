"use client";

import { useTranslations } from "next-intl";
import { useDurationText } from "@/components/perfect-day/use-when-text";
import { CATEGORY_ICON } from "@/lib/perfect-day/icons";
import { lateMinutes, overdueMinutes, taskOutcome, type RowOutcome } from "@/lib/perfect-day/review";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { OversightTask } from "@/types/perfect-day-review.types";
import { AreaTile } from "../area-tile";
import { TONE_TEXT, type Tone } from "./kit";
import { taskName } from "@/lib/perfect-day/task-name";

/* ────────────────────────────────────────────────────────────────────────── */
/*  One task of a review list: [due time] [area icon] [name / what happened]  */
/*  [overdue 2h 44m, 52m late, missed]. The same row serves the template      */
/*  groups of the store view, "Done on time" and a person's list.             */
/* ────────────────────────────────────────────────────────────────────────── */

const TIME_TONE: Partial<Record<RowOutcome, Tone>> = { overdue: "bad", missed: "bad", late: "warn" };

interface SlipRowProps {
  task: OversightTask;
  /** The server clock (ms): "overdue" is judged against it. */
  asOfMs: number;
  /** The store number leads the second line: lists across stores. */
  showStore?: boolean;
  /** The template's name leads the row: lists that are not already grouped by template. */
  showTemplate?: boolean;
  onOpen: (task: OversightTask) => void;
}

export function SlipRow({ task, asOfMs, showStore = false, showTemplate = false, onOpen }: SlipRowProps) {
  const t = useTranslations("perfectDayReview");
  const duration = useDurationText();
  const outcome = taskOutcome(task, asOfMs);
  const CategoryIcon = CATEGORY_ICON[task.template.category];
  const tone = TIME_TONE[outcome] ?? "muted";
  const doneBy = t("row.doneBy", { time: clockTime(task.completed_at), name: task.completed_by?.name ?? "" });
  const decidedBy = task.approval?.decided_by?.name;
  const parts: Record<RowOutcome, { detail: string; trail: string }> = {
    overdue: { detail: "", trail: t("row.overdue", { duration: duration(overdueMinutes(task, asOfMs)) }) },
    missed: { detail: "", trail: t("row.missed") },
    late: { detail: doneBy, trail: t("row.lateBy", { duration: duration(lateMinutes(task)) }) },
    onTime: { detail: doneBy, trail: "" },
    skipped: { detail: [t("row.skipped"), task.skip_reason].filter(Boolean).join(": "), trail: "" },
    rejected: { detail: [t("row.rejected"), decidedBy ? t("task.by", { name: decidedBy }) : ""].filter(Boolean).join(" "), trail: "" },
    waiting: { detail: t("row.waiting"), trail: "" },
    other: { detail: "", trail: "" },
  };
  const { detail, trail } = parts[outcome];
  const own = task.subject_name ?? task.report_type?.label ?? taskName(task);
  const name = showTemplate ? [taskName(task), task.report_type?.label, task.subject_name].filter(Boolean).join(" · ") : own;
  const second = [showStore ? task.store_id : "", detail].filter(Boolean).join(" · ");

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(task)}
        className="grid min-h-11 w-full grid-cols-[40px_20px_minmax(0,1fr)_auto] items-center gap-2 px-3 py-1.5 text-start hover:bg-muted/60"
      >
        <span className={cn("text-[11px] tabular-nums", TONE_TEXT[tone])}>{clockTime(task.due_at)}</span>
        <AreaTile area={task.template.category} icon={CategoryIcon} size="xs" />
        <span className="min-w-0">
          <span className="block truncate text-[12.5px] font-medium">{name}</span>
          {second && <span className="block truncate text-[11px] text-muted-foreground">{second}</span>}
        </span>
        {trail && <span className={cn("text-[11px] tabular-nums", TONE_TEXT[tone])}>{trail}</span>}
      </button>
    </li>
  );
}
