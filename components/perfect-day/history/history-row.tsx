"use client";

import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { CATEGORY_ICON, STATUS_ICON, templateIcon } from "@/lib/perfect-day/icons";
import { lateByMinutes, type HistoryItem, type Outcome } from "@/lib/perfect-day/history";
import { shortName } from "@/lib/perfect-day/row-facts";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { TaskCategory, TaskInstance } from "@/types/perfect-day.types";
import { OverflowText } from "../overflow-text";
import { useDurationText } from "../use-when-text";
import { TONES } from "@/lib/perfect-day/palette";
import { AreaTile } from "../area-tile";
import { taskName } from "@/lib/perfect-day/task-name";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The History row: the SAME anatomy as the shared TaskRow (due time, area   */
/*  icon, name over line 2, trail), because TaskRow cannot say who finished a */
/*  task next to when, nor draw Missed in red; its shell is private to it.    */
/* ────────────────────────────────────────────────────────────────────────── */

type Tone = "red" | "amber" | "emerald" | "muted";

const TONE_CLASS: Record<Tone, string> = {
  red: TONES.late.text,
  amber: TONES.due.text,
  emerald: TONES.done.text,
  muted: "text-muted-foreground",
};

interface TrailPart {
  text: string;
  tone: Tone;
  icon?: LucideIcon;
  /** The icon's own colour when it differs from the text's. */
  iconTone?: Tone;
}

interface Trail {
  main: TrailPart;
  side: TrailPart | null;
}

/** The due time is red for what was missed or is overdue, amber for what was done late. */
const TIME_TONE: Partial<Record<Outcome, Tone>> = { missed: "red", overdue: "red", doneLate: "amber" };

const joinParts = (parts: Array<string | null | undefined | false>): string => parts.filter(Boolean).join(" · ");

interface Words {
  row: (key: string, values?: Record<string, string | number>) => string;
  status: (key: string) => string;
  duration: (minutes: number) => string;
}

/** The trail of a finished task: the check, when and by whom; "22m late" under it when it was late. */
function finishedTrail(task: TaskInstance, outcome: Outcome, w: Words): Trail {
  const lateBy = lateByMinutes(task);
  const side: TrailPart | null = outcome === "doneLate" && lateBy !== null ? { text: w.row("late", { duration: w.duration(lateBy) }), tone: "amber" } : null;
  if (task.status !== "done") {
    return { main: { text: w.status(task.status), tone: "muted", icon: STATUS_ICON[task.status] }, side };
  }
  const time = clockTime(task.completed_at) || w.status("done");
  const text = joinParts([time, shortName(task.completed_by?.name)]);
  return { main: { text, tone: "muted", icon: STATUS_ICON.done, iconTone: "emerald" }, side };
}

const TRAIL_BY_OUTCOME: Record<Outcome, (task: TaskInstance, outcome: Outcome, w: Words) => Trail> = {
  onTime: finishedTrail,
  doneLate: finishedTrail,
  missed: (_task, _outcome, w) => ({ main: { text: w.status("missed"), tone: "red", icon: STATUS_ICON.missed }, side: null }),
  skipped: (task, _outcome, w) => {
    const who = shortName(task.skipped_by?.name);
    return { main: { text: w.status("skipped"), tone: "muted", icon: STATUS_ICON.skipped }, side: who ? { text: who, tone: "muted" } : null };
  },
  overdue: (_task, _outcome, w) => ({ main: { text: w.row("overdue"), tone: "red", icon: STATUS_ICON.late }, side: null }),
  open: (_task, _outcome, w) => ({ main: { text: w.row("open"), tone: "muted", icon: STATUS_ICON.open }, side: null }),
  cancelled: (_task, _outcome, w) => ({ main: { text: w.status("cancelled"), tone: "muted", icon: STATUS_ICON.cancelled }, side: null }),
};

function Glyph({ icon, area }: { icon: LucideIcon; area: TaskCategory }) {
  return <AreaTile area={area} icon={icon} />;
}

function TrailLine({ part }: { part: TrailPart }) {
  const Icon = part.icon;
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1", TONE_CLASS[part.tone])}>
      {Icon && <Icon aria-hidden="true" className={cn("size-3 shrink-0", part.iconTone && TONE_CLASS[part.iconTone])} />}
      <span className="truncate">{part.text}</span>
    </span>
  );
}

interface HistoryRowProps {
  item: HistoryItem;
  /** The area's name in the user's language, line 2 when the task has nothing else to say. */
  areaName: string;
  selected: boolean;
  onSelect: () => void;
}

/** One task of the range as a row; a click opens it in the pane. */
export function HistoryRow({ item, areaName, selected, onSelect }: HistoryRowProps) {
  const t = useTranslations("perfectDay.history");
  const tStatus = useTranslations("perfectDay.status");
  const duration = useDurationText();
  const { task, outcome } = item;
  const words: Words = { row: (key, values) => t(`row.${key}`, values), status: (key) => tStatus(key), duration };
  const trail = TRAIL_BY_OUTCOME[outcome](task, outcome, words);
  const icon = templateIcon(task.template.icon) ?? CATEGORY_ICON[task.template.category];
  // Why it stopped: the skip reason (quoted, it is somebody's words) or the cancel reason (the system's own sentence).
  const reasons: Partial<Record<Outcome, string | null | undefined>> = {
    skipped: task.skip_reason ? t("row.quoted", { text: task.skip_reason }) : null,
    cancelled: task.cancel_reason,
  };
  const reason = reasons[outcome] ?? null;
  const line2 = joinParts([task.subject_name ?? task.report_type?.label, reason]) || areaName;
  return (
    <button
      type="button"
      onClick={onSelect}
      data-task-id={task.id}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "relative grid min-h-11 w-full grid-cols-[2.5rem_1.5rem_minmax(0,1fr)_auto] items-center gap-x-2.5 px-3 py-1.5 text-start transition-colors hover:bg-muted/40",
        selected && "bg-muted/70 before:absolute before:inset-y-1.5 before:start-0 before:w-0.5 before:rounded-full before:bg-foreground",
      )}
    >
      <span className={cn("text-[11.5px] tabular-nums", TONE_CLASS[TIME_TONE[outcome] ?? "muted"])}>{clockTime(task.due_at)}</span>
      <Glyph icon={icon} area={task.template.category} />
      <span className="min-w-0">
        <span className="block break-words text-[12.5px] font-medium leading-snug">{taskName(task)}</span>
        <OverflowText className="mt-px block truncate text-[11px] leading-snug text-muted-foreground" fullText={line2}>
          {line2}
        </OverflowText>
      </span>
      <span className="flex max-w-40 flex-col items-end gap-px text-[11px] tabular-nums">
        <TrailLine part={trail.main} />
        {trail.side && <TrailLine part={trail.side} />}
      </span>
    </button>
  );
}
