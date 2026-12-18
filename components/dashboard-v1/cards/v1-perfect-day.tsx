"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { OverflowText } from "@/components/perfect-day/overflow-text";
import { useDurationText, useWhenText } from "@/components/perfect-day/use-when-text";
import { useCanAccessRoute } from "@/lib/auth/use-auth";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useApprovals } from "@/lib/hooks/use-approvals";
import { useEffectiveStoreCode } from "@/lib/hooks/use-cleaning";
import { useStoreTasks } from "@/lib/hooks/use-store-tasks";
import { CATEGORY_ICON, PLACE_ICON, STATUS_ICON } from "@/lib/perfect-day/icons";
import { displayStatus, timeMs } from "@/lib/perfect-day/status";
import { buildDayStory } from "@/lib/perfect-day/day-story";
import { whenInfo } from "@/lib/perfect-day/when";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { usePerfectDayPanelStore } from "@/lib/store/perfect-day-panel.store";
import { cn } from "@/lib/utils";
import type { DisplayStatus, TaskInstance } from "@/types/perfect-day.types";
import { V1Card, type V1Span } from "../v1-card";
import { V1Empty, V1Metric, V1MetricGrid } from "../v1-ui";
import { TONES } from "@/lib/perfect-day/palette";
import { AreaTile } from "@/components/perfect-day/area-tile";

/* ──────────────────────────────────────────────────────────────────────────
 *  V1PerfectDayCard: the store's Perfect Day at a glance. Done and Late, then
 *  up to three rows (the open tasks the way the Screens chip orders them,
 *  reports waiting for the caller's OK last). Same data as the chip
 *  (useStoreTasks + useApprovals); a row opens the floating panel on it.
 * ────────────────────────────────────────────────────────────────────────── */

/** Rows shown before "+N more". */
const MAX_ROWS = 3;
/** Lower sorts first: ringing, then soon, then the rest (the same order as the chip's summary). */
const RINGING = 0;
const SOON = 1;
const REST = 2;
const INF = Number.POSITIVE_INFINITY;
const LATE_ACCENT = TONES.late.text;
const WARN_TEXT: Partial<Record<DisplayStatus, string>> = {
  late: LATE_ACCENT,
  due: TONES.due.text,
  soon: TONES.next.text,
};

interface OpenRow {
  task: TaskInstance;
  status: DisplayStatus;
}

function urgency(status: DisplayStatus): number {
  if (status === "late" || status === "due") return RINGING;
  return status === "soon" ? SOON : REST;
}

/** The day's open tasks, the most urgent first. */
function openRows(tasks: TaskInstance[], nowMs: number): OpenRow[] {
  return tasks
    .filter((task) => task.status === "open")
    .map((task) => ({ task, status: displayStatus(task, nowMs) }))
    .sort((a, b) => urgency(a.status) - urgency(b.status) || (timeMs(a.task.due_at) ?? INF) - (timeMs(b.task.due_at) ?? INF) || a.task.id - b.task.id);
}

function useCardData(store: string | null) {
  const selectedStore = useSelectedStoreStore((s) => s.selectedStore);
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const allowed = useCanAccessRoute({
    service: "Data",
    method: "GET",
    path: `/engine/stores/${store ?? "store"}/tasks`,
    storeId: selectedStore?.id ?? overviewStores?.[0]?.id,
  });
  const tasks = useStoreTasks(allowed ? store : null);
  const approvals = useApprovals(allowed && store ? [store] : []);
  return { allowed, tasks, approvals };
}

function TaskLine({ row, nowMs, onOpen }: { row: OpenRow; nowMs: number; onOpen: () => void }) {
  const t = useTranslations("perfectDay.v1");
  const whenText = useWhenText();
  const duration = useDurationText();
  const { task, status } = row;
  const when = whenInfo(task, status, nowMs);
  const Icon = CATEGORY_ICON[task.template.category];
  const minutes = when.minutes ?? 0;
  const text = {
    late: t("lateBy", { duration: duration(minutes) }),
    soon: t("inTime", { duration: duration(minutes) }),
  }[status as "late" | "soon"];
  const name = task.template.name;
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-2 rounded-md bg-background/55 px-2.5 py-1.5 text-start transition-colors hover:bg-muted/60">
      <AreaTile area={task.template.category} icon={Icon} size="xs" />
      <OverflowText className="block min-w-0 flex-1 truncate text-[11px] font-medium" fullText={task.subject_name ? `${name} · ${task.subject_name}` : name}>
        {name}
        {task.subject_name ? <span className="font-normal text-muted-foreground"> · {task.subject_name}</span> : null}
      </OverflowText>
      <span className={cn("shrink-0 text-[10.5px] tabular-nums text-muted-foreground", WARN_TEXT[status])}>{text ?? whenText(when)}</span>
    </button>
  );
}

function ApprovalLine({ count, onOpen }: { count: number; onOpen: () => void }) {
  const t = useTranslations("perfectDay.v1");
  const Stamp = STATUS_ICON.waiting_approval;
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-2 rounded-md bg-background/55 px-2.5 py-1.5 text-start transition-colors hover:bg-muted/60">
      <Stamp className={cn("size-3.5 shrink-0", TONES.approve.text)} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-[11px] font-medium">{t("toApprove", { n: count })}</span>
    </button>
  );
}

export function V1PerfectDayCard({ span = 1, className }: { span?: V1Span; className?: string }) {
  const t = useTranslations("perfectDay");
  const store = useEffectiveStoreCode();
  const { allowed, tasks, approvals } = useCardData(store);
  const open = usePerfectDayPanelStore((s) => s.open);

  const { cleaning } = tasks;
  // The same count as the Perfect Day page and panel: the cleaning walk included, reports waiting for an OK not done yet.
  const cleaningDay = useMemo(
    () => (cleaning.allowed && cleaning.date ? { items: cleaning.items, date: cleaning.date } : undefined),
    [cleaning.allowed, cleaning.items, cleaning.date],
  );
  const story = useMemo(() => buildDayStory(tasks.tasks, tasks.nowMs, cleaningDay), [tasks.tasks, tasks.nowMs, cleaningDay]);
  const summary = { done: story.done, total: story.total, late: story.counts.late };
  const rows = useMemo(() => openRows(tasks.tasks, tasks.nowMs), [tasks.tasks, tasks.nowMs]);
  const waiting = store ? approvals.byStore(store).length : 0;

  if (store && !allowed) return null;

  const loaded = tasks.updatedAt !== null;
  const failed = !loaded && tasks.error !== null && !tasks.loading;
  const allDone = loaded && summary.total > 0 && summary.done === summary.total && waiting === 0;
  const shown = rows.slice(0, MAX_ROWS);
  const approvalShown = waiting > 0 && shown.length < MAX_ROWS;
  const hiddenTasks = rows.length - shown.length;
  const more = hiddenTasks + (waiting > 0 && !approvalShown ? waiting : 0);
  const openPanel = (target?: { taskId?: number; focus?: "approve" }) => open("tasks", { storeId: store ?? undefined, ...target });
  const AllDoneIcon = PLACE_ICON.allDone;

  const empty = (() => {
    if (!store) return <V1Empty>{t("v1.pickStore")}</V1Empty>;
    if (failed) {
      return (
        <V1Empty>
          {t("v1.error")} ·{" "}
          <button type="button" onClick={() => void tasks.refetch()} className="underline underline-offset-2 hover:text-foreground">
            {t("v1.retry")}
          </button>
        </V1Empty>
      );
    }
    if (allDone) return <V1Empty icon={AllDoneIcon}>{t("v1.allDone", { done: summary.done, total: summary.total })}</V1Empty>;
    if (loaded && summary.total === 0 && waiting === 0) return <V1Empty>{t("noTasksToday")}</V1Empty>;
    return null;
  })();

  return (
    <V1Card title={t("v1.title")} category="operations" period="D" showPeriodBadge={false} span={span} className={className} headerNote={t("v1.today")}>
      {empty ?? (
        <>
          <V1MetricGrid cols={2}>
            <V1Metric label={t("v1.done")} value={loaded ? `${summary.done}/${summary.total}` : "—"} size="lg" />
            <V1Metric label={t("v1.late")} value={loaded ? summary.late : "—"} accent={summary.late > 0 ? LATE_ACCENT : undefined} size="lg" />
          </V1MetricGrid>
          <div className="mt-3 space-y-1">
            {shown.map((row) => (
              <TaskLine key={row.task.id} row={row} nowMs={tasks.nowMs} onOpen={() => openPanel({ taskId: row.task.id })} />
            ))}
            {approvalShown && <ApprovalLine count={waiting} onOpen={() => openPanel({ focus: "approve" })} />}
            {more > 0 && (
              <button type="button" onClick={() => openPanel()} className="px-2.5 text-[10.5px] font-medium text-muted-foreground hover:text-foreground">
                {t("v1.more", { n: more })}
              </button>
            )}
          </div>
        </>
      )}
    </V1Card>
  );
}
