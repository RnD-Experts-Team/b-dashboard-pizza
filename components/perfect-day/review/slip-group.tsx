"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useDurationText } from "@/components/perfect-day/use-when-text";
import { CATEGORY_ICON } from "@/lib/perfect-day/icons";
import { GROUP_MEMBER_LIMIT, overdueMinutes, type RowOutcome, type TaskGroup } from "@/lib/perfect-day/review";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { OversightTask } from "@/types/perfect-day-review.types";
import { AreaTile } from "../area-tile";
import { CountPill, TONE_BORDER_START, TONE_FRAME, TONE_TEXT, TONE_WASH, type Tone } from "./kit";
import { DayMarks } from "./marks";
import { SlipRow } from "./slip-row";

/* ────────────────────────────────────────────────────────────────────────── */
/*  One framed group of the store view: a template with what is wrong with    */
/*  it at this store (count, due span, its own seven days) and its tasks,     */
/*  worst first, three of them and "Show N more".                             */
/* ────────────────────────────────────────────────────────────────────────── */

const COUNT_ORDER = ["overdue", "missed", "late", "waiting", "rejected", "skipped"] as const satisfies readonly RowOutcome[];
const JOIN = " · ";
const SINGLE = 1;

interface PillFacts {
  value: number;
  tone: Tone;
}

/** Red with the overdue and missed, else amber with the late ones, else the number of tasks. */
function pillOf(group: TaskGroup): PillFacts {
  const hard = (group.tally.overdue ?? 0) + (group.tally.missed ?? 0);
  if (hard > 0) return { value: hard, tone: "bad" };
  const late = group.tally.late ?? 0;
  return late > 0 ? { value: late, tone: "warn" } : { value: group.members.length, tone: "muted" };
}

function useSubline(group: TaskGroup, asOfMs: number): string {
  const t = useTranslations("perfectDayReview.group");
  const duration = useDurationText();
  const [only] = group.members;
  const single = group.members.length === SINGLE && (group.tally.overdue ?? 0) === SINGLE;
  const counts = single
    ? [t("overdueFor", { duration: duration(overdueMinutes(only, asOfMs)) })]
    : COUNT_ORDER.filter((key) => (group.tally[key] ?? 0) > 0).map((key) => t(`count.${key}`, { n: group.tally[key] ?? 0 }));
  const span = group.dueSpan ? t("dueSpan", { from: clockTime(group.dueSpan.from), to: clockTime(group.dueSpan.to) }) : null;
  const past = group.slipDays > 0 ? t("pastDays", { n: group.slipDays, total: group.pastDays }) : null;
  return [...counts, span, past].filter(Boolean).join(JOIN);
}

interface SlipGroupProps {
  group: TaskGroup;
  asOfMs: number;
  onOpenTask: (task: OversightTask) => void;
}

export function SlipGroup({ group, asOfMs, onOpenTask }: SlipGroupProps) {
  const t = useTranslations("perfectDayReview.group");
  const [expanded, setExpanded] = useState(false);
  const Icon = CATEGORY_ICON[group.category];
  const pill = pillOf(group);
  const subline = useSubline(group, asOfMs);
  const rest = group.members.length - GROUP_MEMBER_LIMIT;
  const shown = expanded ? group.members : group.members.slice(0, GROUP_MEMBER_LIMIT);

  return (
    <section className={cn("overflow-clip rounded-[10px] border border-s-2 bg-card", TONE_FRAME[pill.tone], TONE_BORDER_START[pill.tone])}>
      <header className={cn("grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2", TONE_WASH[pill.tone])}>
        <AreaTile area={group.category} icon={Icon} />
        <span className="min-w-0">
          <b className="block truncate text-[12.5px] font-semibold">{group.name}</b>
          <small className="block text-[11px] text-muted-foreground">{subline}</small>
        </span>
        <span className="flex items-center gap-2">
          <DayMarks marks={group.days} />
          <CountPill value={pill.value} tone={pill.tone} />
        </span>
      </header>
      <ul className={cn("divide-y divide-border/60 border-t", expanded && "max-h-72 overflow-y-auto")}>
        {shown.map((task) => (
          <SlipRow key={task.id} task={task} asOfMs={asOfMs} onOpen={onOpenTask} />
        ))}
      </ul>
      {rest > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className={cn("block w-full border-t px-3 py-2 text-start text-[11.5px] hover:text-foreground", TONE_TEXT.muted)}
        >
          {expanded ? t("showFewer") : t("showMore", { n: rest })}
        </button>
      )}
    </section>
  );
}
