"use client";

import { useTranslations } from "next-intl";
import { displayStatus } from "@/lib/perfect-day/status";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { TaskInstance } from "@/types/perfect-day.types";
import { TONE_FILL, TONE_TEXT, type Tone } from "./kit";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Appeared 08:00 ── Due 09:00 ── Late 09:15 ── Done 09:52.                  */
/*  The grace between due and late is amber; the stretch after late is amber  */
/*  when the task was finished late and red while it is overdue or missed.    */
/* ────────────────────────────────────────────────────────────────────────── */

const DOT: Record<Tone, string> = { ...TONE_FILL, muted: "bg-muted-foreground/50" };

const LINE: Record<Tone, string> = { ...TONE_FILL, muted: "bg-border" };

interface Node {
  key: string;
  time: string;
  label: string;
  /** The dot, and the colour of the time. */
  dot: Tone;
  /** The line that arrives at this node from the one before. */
  into: Tone;
}

type TimelineT = ReturnType<typeof useTranslations>;

/** The last node: how the task ended, or that it is overdue right now. */
function endNode(task: TaskInstance, nowMs: number, t: TimelineT): Node | null {
  const status = displayStatus(task, nowMs);
  const finishedAt = clockTime(task.completed_at);
  const byStatus: Partial<Record<typeof status, () => Node>> = {
    done: () => ({ key: "done", time: finishedAt, label: t("done"), dot: "good", into: task.was_late ? "warn" : "muted" }),
    missed: () => ({ key: "missed", time: "", label: t("missed"), dot: "bad", into: "bad" }),
    late: () => ({ key: "overdue", time: clockTime(new Date(nowMs).toISOString()), label: t("overdue"), dot: "bad", into: "bad" }),
    skipped: () => ({ key: "skipped", time: finishedAt, label: t("skipped"), dot: "muted", into: "muted" }),
    rejected: () => ({ key: "rejected", time: clockTime(task.approval?.decided_at), label: t("rejected"), dot: "muted", into: "muted" }),
    waiting_approval: () => ({
      key: "waiting",
      time: clockTime(task.approval?.requested_at ?? task.completed_at),
      label: t("waiting"),
      dot: "muted",
      into: "muted",
    }),
  };
  return byStatus[status]?.() ?? null;
}

interface TimelineStripProps {
  task: TaskInstance;
  /** The clock the task is judged against: an open task past its late time shows "Overdue now". */
  nowMs: number;
}

export function TimelineStrip({ task, nowMs }: TimelineStripProps) {
  const t = useTranslations("perfectDayReview.timeline");
  const end = endNode(task, nowMs, t);
  const ranLate = task.was_late || end?.key === "missed" || end?.key === "overdue";
  const nodes: Node[] = [
    { key: "appeared", time: clockTime(task.appears_at), label: t("appeared"), dot: "muted", into: "muted" },
    { key: "due", time: clockTime(task.due_at), label: t("due"), dot: "muted", into: "muted" },
    ...(ranLate && task.late_at ? [{ key: "late", time: clockTime(task.late_at), label: t("late"), dot: "warn" as Tone, into: "warn" as Tone }] : []),
    ...(end ? [end] : []),
  ];

  return (
    <ol className="flex items-start gap-1.5 text-[10.5px] tabular-nums text-muted-foreground">
      {nodes.map((node, index) => (
        <li key={node.key} className={cn("flex items-start gap-1.5", index > 0 && "min-w-0 flex-1")}>
          {index > 0 && <span aria-hidden="true" className={cn("mt-[7px] h-0.5 flex-1 rounded", LINE[node.into])} />}
          <span className="flex shrink-0 flex-col items-center gap-0.5 whitespace-nowrap">
            <i aria-hidden="true" className={cn("block size-2 rounded-full", DOT[node.dot])} />
            <b className={cn("text-[11px] font-medium", node.dot === "muted" || node.dot === "good" ? "text-foreground" : TONE_TEXT[node.dot])}>{node.time}</b>
            <span>{node.label}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
