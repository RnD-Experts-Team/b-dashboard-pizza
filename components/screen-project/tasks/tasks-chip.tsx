"use client";

import { useMemo } from "react";
import { Stamp, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useWhenText } from "@/components/perfect-day/use-when-text";
import { PLACE_ICON } from "@/lib/perfect-day/icons";
import { buildDayStory } from "@/lib/perfect-day/day-story";
import { summarize, type ChipTone } from "@/lib/perfect-day/summary";
import { whenInfo } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import { ProgressRing } from "./progress-ring";
import { useScreenTasksUiStore } from "./tasks-ui.store";
import { useScreenStoreTasks } from "./use-task-store";
import { taskName } from "@/lib/perfect-day/task-name";

/** The chip's look (always over the dark bar): calm until a task is soon (sky), due (amber wash) or late (rose wash, softly pulsing). */
type ChipLook = ChipTone | "late";

const TONE: Record<ChipLook, string> = {
  idle: "bg-white/5 text-white/70",
  soon: "bg-linear-to-br from-sky-500/25 to-sky-500/10 text-sky-200 ring-1 ring-sky-400/30",
  due: "bg-linear-to-br from-amber-500/30 to-amber-500/10 text-amber-100 ring-1 ring-amber-400/35",
  late: "animate-pulse bg-linear-to-br from-rose-500/35 to-rose-500/10 text-rose-100 ring-1 ring-rose-400/40 motion-reduce:animate-none",
};

const SEGMENT_HOVER = "hover:bg-white/10 hover:text-white";
const AllDoneIcon = PLACE_ICON.allDone;

/**
 * Bottom-bar chip, kept small so the bar's buttons stay on screen: "[ring] 5/12 · ⚠ 3 | [stamp] 2"
 * (done of all, the cleaning walk included, then how many are late). What is next and the task
 * names live in the panel and the toast, not here. The first
 * button opens the task panel; the stamp segment (only while reports wait on the
 * viewer's OK at this store) opens it on the first of them. Renders nothing for
 * someone who may not read the store's tasks.
 */
export function TasksChip({ storeNumber }: { storeNumber: string }) {
  const t = useTranslations("perfectDay.chip");
  const whenText = useWhenText();
  const { allowed, tasks, approvals } = useScreenStoreTasks(storeNumber);
  const panelOpen = useScreenTasksUiStore((s) => s.panelOpen);
  const toggle = useScreenTasksUiStore((s) => s.togglePanel);
  const openPanel = useScreenTasksUiStore((s) => s.openPanel);

  const summary = useMemo(() => summarize(tasks.tasks, tasks.nowMs), [tasks.tasks, tasks.nowMs]);
  const { cleaning } = tasks;
  const cleaningDay = useMemo(
    () => (cleaning.allowed && cleaning.date ? { items: cleaning.items, date: cleaning.date } : undefined),
    [cleaning.allowed, cleaning.items, cleaning.date],
  );
  // The same done / total / late as the panel and the Perfect Day page.
  const story = useMemo(() => buildDayStory(tasks.tasks, tasks.nowMs, cleaningDay), [tasks.tasks, tasks.nowMs, cleaningDay]);
  const waiting = useMemo(() => approvals.byStore(storeNumber), [approvals, storeNumber]);
  if (!allowed) return null;

  const allDone = story.total > 0 && story.done === story.total;
  const next = summary.next && summary.nextStatus ? `${taskName(summary.next)} ${whenText(whenInfo(summary.next, summary.nextStatus, tasks.nowMs))}` : null;
  const loading = tasks.updatedAt === null;
  const counts = loading ? "…" : `${story.done}/${story.total}`;
  const late = loading ? 0 : story.counts.late;
  const look: ChipLook = late > 0 ? "late" : summary.tone;
  const showAllDone = allDone && !next;
  const shown = showAllDone ? t("allDoneCount", { done: story.done, total: story.total }) : counts;

  return (
    <span className={cn("inline-flex h-9 min-w-0 shrink-0 items-center overflow-hidden rounded-xl text-xs transition-colors", TONE[look], panelOpen && look === "idle" && "bg-white/15 text-white ring-1 ring-white/20")}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={panelOpen}
        aria-label={showAllDone ? shown : t("aria", { counts, next: next ?? "" })}
        title={showAllDone ? shown : t("aria", { counts, next: next ?? "" })}
        className={cn("flex h-full min-w-0 items-center gap-1.5 px-2.5", SEGMENT_HOVER)}
      >
        {showAllDone ? <AllDoneIcon className="size-3.5 shrink-0" aria-hidden="true" /> : <ProgressRing fraction={summary.total > 0 ? summary.done / summary.total : 0} />}
        <span className="font-semibold tabular-nums">{shown}</span>
        {late > 0 && (
          <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
            {t("late", { n: late })}
          </span>
        )}
      </button>
      {waiting.length > 0 && (
        <button
          type="button"
          onClick={() => openPanel(waiting[0].id)}
          aria-label={t("approvals", { n: waiting.length })}
          className={cn("flex h-full items-center gap-1.5 border-s border-white/15 px-2.5", SEGMENT_HOVER)}
        >
          <Stamp className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="font-semibold tabular-nums">{waiting.length}</span>
        </button>
      )}
    </span>
  );
}
