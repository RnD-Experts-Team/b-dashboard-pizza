"use client";

import { useEffect, useMemo, useRef } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertToast, LateEdge } from "@/components/perfect-day/alert/alert-toast";
import { useRingingTasks, useTaskAlerts } from "@/components/perfect-day/alert/use-task-alerts";
import { CaptureProvider } from "@/components/perfect-day/capture-context";
import { TaskBoard } from "@/components/perfect-day/task-board";
import { PanelSizeButton } from "@/components/perfect-day/panel-size-button";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/lib/auth/auth.store";
import { SNOOZE_MINUTES } from "@/lib/perfect-day/constants";
import { displayStatus } from "@/lib/perfect-day/status";
import { summarize } from "@/lib/perfect-day/summary";
import { useTaskPanelSizeStore } from "@/lib/store/task-panel-size.store";
import { cn } from "@/lib/utils";
import type { TaskInstance } from "@/types/perfect-day.types";
import { captureApi } from "./capture-frame";
import { useScreenTasksUiStore } from "./tasks-ui.store";
import { useScreenStoreTasks } from "./use-task-store";
import { taskName } from "@/lib/perfect-day/task-name";

/** The panel is the side column's box, but never narrower than a task's steps and proof buttons can use. */
const PANEL_MIN_WIDTH_PX = 400;
/** ...and never wider than this share of the tile area, so the main tile stays visible beside it. */
const PANEL_MAX_WIDTH = "45%";
/** The bigger view: room for the list of steps beside the open one; part of the main tile stays visible on a wide screen. */
const PANEL_BIG_WIDTH_PX = 960;
/** Space between the main tile and the side column (screen-project-view's PANEL_GAP). */
const COLUMN_GAP_PX = 12;

export interface TasksLayerLayout {
  /** Desktop layout: the side tiles are a column on the end side. */
  isLg: boolean;
  /** Width of the side column (px). */
  sideWidth: number;
  hasSidePanel: boolean;
}

/**
 * "Opening cash done · 6 of 12" once a task the person just finished leaves the
 * open list. Only while the panel is open (that is where tasks get done), and
 * never for the first load of the list.
 */
function useDoneToast(tasks: TaskInstance[], nowMs: number, ready: boolean, panelOpen: boolean): void {
  const t = useTranslations("perfectDay.toast");
  const seen = useRef<Map<number, TaskInstance["status"]> | null>(null);
  const summary = useMemo(() => summarize(tasks, nowMs), [tasks, nowMs]);

  useEffect(() => {
    if (!ready) return;
    const before = seen.current;
    seen.current = new Map(tasks.map((task) => [task.id, task.status]));
    if (!before || !panelOpen) return;
    const finished = tasks.filter((task) => task.status === "done" && before.get(task.id) === "open");
    finished.forEach((task) =>
      toast(t("doneCount", { name: taskName(task), done: summary.done, total: summary.total }), { id: `perfect-day-done-${task.id}` }),
    );
  }, [tasks, ready, panelOpen, summary.done, summary.total, t]);
}

/**
 * Everything the Screens view shows for tasks besides the bar chip: the panel
 * over the side tile column and, while a task is due or late and the panel is
 * closed, the toast on the main tile (plus, once late, a steady red edge, the
 * beeps and the flashing title). A task that is merely "soon" shows only on the
 * chip, and approvals never alert. A super admin never gets the alert, only the
 * chip and the panel. Mounted inside the tile area.
 */
export function ScreenTasksLayer({ storeNumber, layout }: { storeNumber: string; layout: TasksLayerLayout }) {
  const t = useTranslations("perfectDay");
  const { allowed, tasks, approvals } = useScreenStoreTasks(storeNumber);
  const panelOpen = useScreenTasksUiStore((s) => s.panelOpen);
  const selectedId = useScreenTasksUiStore((s) => s.selectedId);
  const big = useTaskPanelSizeStore((s) => s.big);
  const { openPanel, closePanel, select, setScreensMounted } = useScreenTasksUiStore.getState();

  const ringing = useRingingTasks(tasks.tasks, tasks.nowMs);
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin());
  const alerting = !isSuperAdmin && allowed && !panelOpen && ringing.length > 0;
  useTaskAlerts(ringing, alerting, tasks.nowMs);
  useDoneToast(tasks.tasks, tasks.nowMs, allowed && tasks.updatedAt !== null, panelOpen);

  // Leaving the Screens page closes the panel; while here, this layer owns the due alert.
  useEffect(() => closePanel, [closePanel]);
  useEffect(() => {
    setScreensMounted(true);
    return () => setScreensMounted(false);
  }, [setScreensMounted]);

  // Esc closes the panel.
  useEffect(() => {
    if (!panelOpen) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closePanel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelOpen, closePanel]);

  if (!allowed) return null;

  const lead = ringing[0] ?? null;
  const extra = ringing.length - 1;
  const late = ringing.some((task) => displayStatus(task, tasks.nowMs) === "late");
  const leadLate = lead !== null && displayStatus(lead, tasks.nowMs) === "late";
  const mainWidth = layout.isLg && layout.hasSidePanel ? `calc(100% - ${layout.sideWidth + COLUMN_GAP_PX}px)` : "100%";
  const panelSize = big ? { width: PANEL_BIG_WIDTH_PX, maxWidth: "100%" } : { width: Math.max(layout.sideWidth, PANEL_MIN_WIDTH_PX), maxWidth: PANEL_MAX_WIDTH };

  const snooze = async () => {
    if (!lead) return;
    try {
      await tasks.snooze(lead, SNOOZE_MINUTES);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("alert.snoozeFailed"));
    }
  };

  return (
    <>
      {panelOpen && (
        <div
          role="dialog"
          aria-label={t("panel.title")}
          style={layout.isLg ? panelSize : undefined}
          className={cn(
            "dark absolute z-40 flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/95 text-foreground shadow-xl shadow-black/40 backdrop-blur-md",
            layout.isLg ? "inset-y-0 end-0" : "inset-0",
          )}
        >
          <div className="flex shrink-0 items-center gap-2 border-b border-white/10 px-3 py-2">
            <h2 className="font-heading text-sm font-semibold">{t("panel.title")}</h2>
            <span className="text-xs tabular-nums text-white/50">{storeNumber}</span>
            <span className="flex-1" />
            {/* On a small screen the panel already fills the view. */}
            {layout.isLg && <PanelSizeButton className="h-7 gap-1.5 px-2 text-xs text-white/60 hover:bg-white/10 hover:text-white" />}
            <Button type="button" variant="ghost" size="icon" className="size-7 text-white/60 hover:bg-white/10 hover:text-white" onClick={closePanel} aria-label={t("panel.close")}>
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
          {/* The padding sits inside what scrolls: on the scroller itself, rows would show through it above a stuck group header. */}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="p-3">
              <CaptureProvider value={captureApi}>
                <TaskBoard tasks={tasks} approvals={approvals} layout="stacked" selectedId={selectedId} onSelect={select} />
              </CaptureProvider>
            </div>
          </div>
        </div>
      )}

      {alerting && lead && (
        <div className="pointer-events-none absolute top-3 z-30 flex justify-center px-3" style={{ insetInlineStart: 0, width: mainWidth }}>
          <AlertToast lead={lead} late={leadLate} extra={extra} surface="overlay" onDoIt={() => openPanel(lead.id)} onSnooze={() => void snooze()} />
        </div>
      )}

      {alerting && late && <LateEdge surface="overlay" />}
    </>
  );
}
