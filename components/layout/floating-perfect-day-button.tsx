"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ClipboardList, StickyNote, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DebriefNotepad } from "@/components/layout/debrief-notepad";
import { AttentionSweep } from "@/components/perfect-day/alert/attention-sweep";
import { DashboardTaskAlert } from "@/components/perfect-day/alert/dashboard-task-alert";
import { DebriefTab } from "@/components/perfect-day/debrief/debrief-tab";
import { PanelSizeButton } from "@/components/perfect-day/panel-size-button";
import { TaskBoard } from "@/components/perfect-day/task-board";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useCanAccessRoute } from "@/lib/auth/use-auth";
import { useApprovals } from "@/lib/hooks/use-approvals";
import { useStoreTasks } from "@/lib/hooks/use-store-tasks";
import { debriefTemplate } from "@/lib/perfect-day/debrief";
import { PLACE_ICON } from "@/lib/perfect-day/icons";
import { displayStatus } from "@/lib/perfect-day/status";
import { useFabPositionStore } from "@/lib/store/fab-position.store";
import { usePerfectDayPanelStore, type PerfectDayPanelTab } from "@/lib/store/perfect-day-panel.store";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { useTaskPanelSizeStore } from "@/lib/store/task-panel-size.store";
import { cn } from "@/lib/utils";
import type { ApprovalsApi } from "@/types/perfect-day.types";

/* ──────────────────────────────────────────────────────────────────────────
 *  FloatingPerfectDayButton: the draggable round button on every dashboard
 *  page and the panel it opens above itself (a bottom sheet on phones).
 *  Three tabs: Tasks (the Perfect Day board of the chosen store, with the
 *  approvals waiting for the caller), Debrief (where the store has that
 *  task) and the device-only Notepad.
 *  Hidden on the Screens routes: there the chip carries the tasks.
 *  While it has a number on it, a red wash with a shining border
 *  crosses it for ten seconds every 30 seconds
 *  (AttentionSweep); the first visit to each store of the day plays the opening scene.
 *  It also carries the dashboard-wide due alert (DashboardTaskAlert) on the
 *  same list and poll, so a due or late task reaches the manager on any page.
 * ────────────────────────────────────────────────────────────────────────── */

/** The button's width until it is measured (its label sets the real one). */
const FAB_W = 132;
const FAB_H = 44;
/** Minimum gap from each screen edge. */
const EDGE = 8;
/** Gap between the button and its panel (desktop). */
const PANEL_GAP = 10;
/** Required clearance above the mobile bottom nav bar. */
const BOTTOM_NAV_GAP = 10;
const MOBILE_MAX_WIDTH = 640;
/** Pointer travel (px) after which a press counts as a drag, not a click. */
const DRAG_THRESHOLD = 5;
/** Badge counts above this read "99+". */
const BADGE_MAX = 99;
const SCREENS_ROUTE = "/dashboard/screen-project";
const NO_STORES: string[] = [];
const PERFECT_DAY_ROUTE = "/dashboard/perfect-day";
const HIDDEN_ON: readonly string[] = [SCREENS_ROUTE, PERFECT_DAY_ROUTE];
/** A dialog or sheet opened from the panel sits above it; clicks there are not "outside". */
const OVERLAY_SELECTOR = '[role="dialog"]:not([data-pd-panel]), [role="alertdialog"], [data-sonner-toast]';

interface StoreOption {
  /** The store NUMBER (03795-00012). */
  number: string;
  name: string;
}

const TAB_CLASS = "flex min-w-0 flex-1 items-center justify-center gap-1.5 border-b-2 -mb-px px-2 py-2.5 text-[11px] font-medium transition-colors";

/** Extra bottom clearance so the button never rests on the mobile bottom nav bar (0 when it is not mounted). */
function getBottomNavClearance(): number {
  if (typeof document === "undefined") return 0;
  const bar = document.getElementById("bottom-nav-bar");
  return bar ? bar.getBoundingClientRect().height + BOTTOM_NAV_GAP : 0;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** Right-to-left (Arabic): the button starts in the bottom-left corner, off the sidebar on the right. */
const isRtl = (): boolean => document.documentElement.dir === "rtl";

function useStoreOptions(): StoreOption[] {
  const overviewStores = useAuthStore((s) => s.overviewStores);
  return useMemo(() => {
    const named = (overviewStores ?? []).flatMap((store) => (store.storeId ? [{ number: store.storeId, name: store.name || store.storeId }] : []));
    return Array.from(new Map(named.map((option) => [option.number, option])).values());
  }, [overviewStores]);
}

const subscribeResize = (onChange: () => void): (() => void) => {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
};
/** "WxH" of the window; "" on the server, so the button mounts only on the client. */
const viewportSnapshot = (): string => `${window.innerWidth}x${window.innerHeight}`;
const serverViewport = (): string => "";

/** The FAB's drag state: a free 2-D drag clamped to the viewport; a press that moved is not a click. */
function useDraggableFab() {
  // The label ("Your Perfect Day") sets the width: measured, so the button never runs off the screen.
  const [fabWidth, setFabWidth] = useState(FAB_W);
  const observer = useRef<ResizeObserver | null>(null);
  const measureRef = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    const measure = () => setFabWidth(Math.ceil(el.getBoundingClientRect().width) || FAB_W);
    measure();
    observer.current = new ResizeObserver(measure);
    observer.current.observe(el);
  }, []);
  const viewport = useSyncExternalStore(subscribeResize, viewportSnapshot, serverViewport);
  const [dragged, setDragged] = useState<{ x: number; y: number } | null>(null);
  const hasDragged = useRef(false);
  const origin = useRef<{ px: number; py: number; ex: number; ey: number } | null>(null);
  const setSharedPos = useFabPositionStore((s) => s.setDebriefPos);

  const bounds = (x: number, y: number) => ({
    x: clamp(x, EDGE, window.innerWidth - fabWidth - EDGE),
    y: clamp(y, EDGE, window.innerHeight - FAB_H - EDGE - getBottomNavClearance()),
  });
  // Until it is dragged the button rests in the bottom corner away from the sidebar (right, or left in RTL);
  // a resize pulls it back inside the window.
  const restX = (): number => (isRtl() ? 0 : window.innerWidth);
  const pos = viewport === "" ? null : bounds(dragged?.x ?? restX(), dragged?.y ?? window.innerHeight);
  const isMobile = viewport !== "" && window.innerWidth < MOBILE_MAX_WIDTH;

  // Other floating bubbles (the break timer) stay anchored beside the button as it moves.
  const posX = pos?.x;
  const posY = pos?.y;
  useEffect(() => {
    if (posX !== undefined && posY !== undefined) setSharedPos({ x: posX, y: posY });
  }, [posX, posY, setSharedPos]);

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!pos) return;
      hasDragged.current = false;
      origin.current = { px: e.clientX, py: e.clientY, ex: pos.x, ey: pos.y };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const start = origin.current;
      if (!start) return;
      const dx = e.clientX - start.px;
      const dy = e.clientY - start.py;
      if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) hasDragged.current = true;
      if (hasDragged.current) setDragged(bounds(start.ex + dx, start.ey + dy));
    },
    onPointerUp: () => {
      origin.current = null;
    },
  };

  /** True once, right after a drag, so the release is not taken as a click. */
  const consumeDrag = (): boolean => {
    const dragged = hasDragged.current;
    hasDragged.current = false;
    return dragged;
  };

  return { pos, isMobile, handlers, consumeDrag, measureRef };
}

interface BadgeProps {
  alerts: number;
  approvals: number;
}

function FabBadge({ alerts, approvals }: BadgeProps) {
  const t = useTranslations("perfectDay.floating.badge");
  if (alerts === 0 && approvals === 0) return null;
  const urgent = alerts > 0;
  const count = urgent ? alerts : approvals;
  return (
    <span
      aria-label={urgent ? t("alerts", { n: alerts }) : t("approvals", { n: approvals })}
      className={cn(
        "pointer-events-none absolute -end-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[9px] font-bold leading-none",
        urgent ? "bg-rose-500 text-white ring-2 ring-background dark:bg-rose-500" : "bg-violet-500/15 text-violet-700 ring-1 ring-violet-500/30 dark:bg-violet-500/25 dark:text-violet-200",
      )}
    >
      {count > BADGE_MAX ? `${BADGE_MAX}+` : count}
    </span>
  );
}

interface PanelProps {
  stores: StoreOption[];
  storeNumber: string | null;
  onStoreChange: (store: string | null) => void;
  tab: PerfectDayPanelTab;
  onTabChange: (tab: PerfectDayPanelTab) => void;
  selectedTaskId: number | null;
  onSelectTask: (id: number | null) => void;
  tasks: ReturnType<typeof useStoreTasks>;
  approvals: ApprovalsApi;
  onClose: () => void;
}

function PanelContent({ stores, storeNumber, onStoreChange, tab, onTabChange, selectedTaskId, onSelectTask, tasks, approvals, onClose }: PanelProps) {
  const t = useTranslations("perfectDay.floating");
  const tNotepad = useTranslations("notepad");
  const TasksIcon = PLACE_ICON.perfectDay;
  const canDebrief = storeNumber !== null && debriefTemplate(tasks.reportIt) !== undefined;
  // A store without the debrief has no such tab: the panel falls back to its tasks.
  const shown = tab === "debrief" && !canDebrief ? "tasks" : tab;
  const tabs: Array<{ id: PerfectDayPanelTab; label: string; icon: typeof TasksIcon }> = [
    { id: "tasks", label: t("tabs.tasks"), icon: TasksIcon },
    ...(canDebrief ? [{ id: "debrief" as const, label: t("tabs.debrief"), icon: ClipboardList }] : []),
    { id: "notepad", label: tNotepad("tab"), icon: StickyNote },
  ];
  return (
    <>
      <div className="shrink-0 rounded-t-2xl border-b border-border/60 bg-background px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="min-w-0 truncate text-xs font-semibold text-foreground">{t("title")}</h3>
          <div className="flex shrink-0 items-center gap-2">
            <PanelSizeButton className="h-7 gap-1.5 px-2 text-[11px] text-muted-foreground hover:text-foreground" />
            <Select value={storeNumber ?? ""} onValueChange={(v) => onStoreChange(v || null)} disabled={stores.length === 0}>
              <SelectTrigger aria-label={t("store")} className="h-7 w-auto max-w-40 gap-1.5 rounded-full border-0 bg-muted/60 px-3 text-[11px] font-medium shadow-none hover:bg-muted focus:ring-0 focus:ring-offset-0">
                <SelectValue placeholder={t("noStore")} />
              </SelectTrigger>
              <SelectContent position="popper" className="max-h-40 overflow-y-auto">
                {stores.map((s) => (
                  <SelectItem key={s.number} value={s.number}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="ghost" size="icon" className="size-6 rounded-lg text-muted-foreground hover:text-foreground" onClick={onClose} aria-label={t("close")}>
              <X className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* The stage the opening scene covers: everything under the title bar, so the store and the close button stay in reach. */}
      <div data-pd-stage="" className="relative flex min-h-0 flex-1 flex-col">
        <div role="tablist" className="flex shrink-0 border-b border-border/40">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={shown === id}
              onClick={() => onTabChange(id)}
              className={cn(TAB_CLASS, shown === id ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Keyed on the tab so switching replays a pure fade (a slide would grow the scroll area for a frame). */}
          <div key={shown} className="animate-in fade-in-0 p-3 duration-200 ease-out motion-reduce:animate-none">
            {shown === "notepad" && <DebriefNotepad />}
            {shown === "debrief" && storeNumber !== null && <DebriefTab store={storeNumber} tasks={tasks} />}
            {shown === "tasks" && storeNumber === null && <p className="py-10 text-center text-xs text-muted-foreground">{t("noStore")}</p>}
            {shown === "tasks" && storeNumber !== null && (
              <TaskBoard tasks={tasks} approvals={approvals} layout="stacked" animated selectedId={selectedTaskId} onSelect={onSelectTask} />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export function FloatingPerfectDayButton() {
  const pathname = usePathname();
  const t = useTranslations("perfectDay.floating");
  const big = useTaskPanelSizeStore((s) => s.big);
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState<PerfectDayPanelTab>("tasks");
  const [pick, setPick] = useState<{ store: string; sidebar: string | null } | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const { pos, isMobile, handlers, consumeDrag, measureRef } = useDraggableFab();

  const stores = useStoreOptions();
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const selectedStore = useSelectedStoreStore((s) => s.selectedStore);
  const clearPending = usePerfectDayPanelStore((s) => s.clearPending);

  // The panel follows the sidebar's store; a pick in the panel's own select holds until the sidebar changes again.
  const sidebarStore = selectedStore?.storeId ?? overviewStores?.[0]?.storeId ?? null;
  const storeNumber = pick && pick.sidebar === sidebarStore ? pick.store : sidebarStore;
  const setStoreNumber = useCallback((store: string | null) => setPick(store ? { store, sidebar: sidebarStore } : null), [sidebarStore]);

  // Something asked the panel open (the V1 card, the Daily plan): land on its store and task.
  useEffect(
    () =>
      usePerfectDayPanelStore.subscribe((state) => {
        if (!state.pendingTab) return;
        const { pendingTab, pendingTarget } = state;
        if (pendingTarget?.storeId) setStoreNumber(pendingTarget.storeId);
        setSelectedTaskId(pendingTarget?.taskId ?? null);
        setTab(pendingTab);
        setIsOpen(true);
        clearPending();
      }),
    [setStoreNumber, clearPending],
  );

  const numericId = overviewStores?.find((o) => o.storeId === storeNumber)?.id ?? selectedStore?.id ?? overviewStores?.[0]?.id;
  const allowed = useCanAccessRoute({ service: "Data", method: "GET", path: `/engine/stores/${storeNumber ?? "store"}/tasks`, storeId: numericId });
  // An approver without data entry here (Schedule Specialist, Upper MGMT) still gets the button and its badge: the panel shows To approve.
  const canApprove = useCanAccessRoute({ service: "Data", method: "GET", path: "/engine/approvals", storeId: numericId });
  const tasks = useStoreTasks(allowed ? storeNumber : null);
  const approvals = useApprovals(canApprove && storeNumber ? [storeNumber] : NO_STORES);

  const alerts = useMemo(() => {
    const due = new Set(["due", "late"]);
    return tasks.tasks.filter((task) => due.has(displayStatus(task, tasks.nowMs))).length;
  }, [tasks.tasks, tasks.nowMs]);
  const waiting = storeNumber ? approvals.byStore(storeNumber).length : 0;

  // Hidden where Perfect Day is already on screen: the Screens chip and the Perfect Day pages themselves
  // (there it would cover the task's pinned Mark done / Send for approval and repeat the page).
  // The due alert still rings on those pages; on Screens it stays quiet by itself (that view rings its own).
  const hidden = HIDDEN_ON.some((route) => pathname.includes(route));
  const alert = <DashboardTaskAlert tasks={tasks} storeNumber={allowed ? storeNumber : null} quiet={!hidden && isOpen && tab === "tasks"} />;
  if (!allowed && !canApprove) return null;
  if (hidden) return alert;

  const TriggerIcon = PLACE_ICON.perfectDay;
  const panel = (
    <PanelContent
      stores={stores}
      storeNumber={storeNumber}
      onStoreChange={setStoreNumber}
      tab={tab}
      onTabChange={setTab}
      selectedTaskId={selectedTaskId}
      onSelectTask={setSelectedTaskId}
      tasks={tasks}
      approvals={approvals}
      onClose={() => setIsOpen(false)}
    />
  );
  const label = (
    <>
      <TriggerIcon className="size-4" />
      <span className="hidden xs:inline sm:inline">{t("title")}</span>
    </>
  );
  const fab = (
    <>
      <Button
        aria-label={t("open")}
        className={cn(
          "relative h-11 cursor-grab select-none touch-none gap-2 rounded-full border px-4 text-xs font-medium shadow-lg transition-all duration-300 ease-in-out active:cursor-grabbing sm:px-5",
          // A neutral focus ring: the shared Button one follows the theme's --ring, which is blue in some themes.
          "focus-visible:ring-gray-500/30 dark:focus-visible:ring-gray-400/30",
          isOpen
            ? "border-gray-700 bg-gray-900 text-white dark:border-gray-300 dark:bg-gray-100 dark:text-gray-900"
            : "border-gray-800 bg-black text-white dark:border-gray-200 dark:bg-white dark:text-black",
        )}
        size="sm"
      >
        {label}
        {!isOpen && alerts + waiting > 0 && <AttentionSweep className="gap-2">{label}</AttentionSweep>}
      </Button>
      {!isOpen && <FabBadge alerts={alerts} approvals={waiting} />}
    </>
  );
  const anchor = { "data-report-target": "floating", "data-report-label": t("open") } as const;

  return (
    <>
      {alert}
      {isOpen && isMobile && (
        <>
          <div className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm" onClick={() => setIsOpen(false)} aria-hidden="true" />
          <div className={cn("fixed inset-x-0 bottom-0 z-50 flex flex-col border-border/60 bg-background shadow-2xl", big ? "h-dvh" : "h-[80vh] rounded-t-2xl border-x border-t")}>
            <div className="flex shrink-0 justify-center pt-2">
              <div className="h-1 w-10 rounded-full bg-muted-foreground/30" />
            </div>
            {panel}
          </div>
        </>
      )}

      {/* Gone while the sheet is open: it would cover the task's Mark done. The sheet has its own close. */}
      {pos && isMobile && !isOpen && (
        <div {...anchor} ref={measureRef} className="fixed z-50" style={{ left: pos.x, top: pos.y, touchAction: "none" }} {...handlers} onClick={() => !consumeDrag() && setIsOpen((prev) => !prev)}>
          {fab}
        </div>
      )}

      {pos && !isMobile && (
        <Popover open={isOpen} onOpenChange={(next) => !consumeDrag() && setIsOpen(next)}>
          <PopoverTrigger asChild>
            <div {...anchor} ref={measureRef} className="fixed z-50" style={{ left: pos.x, top: pos.y, touchAction: "none" }} {...handlers}>
              {/* What the panel hangs on: the button, or in the bigger view the bottom middle of the window. */}
              <PopoverAnchor asChild>
                <span aria-hidden="true" className={cn("pointer-events-none", big ? "fixed bottom-1 left-1/2 size-0" : "absolute inset-0")} />
              </PopoverAnchor>
              {fab}
            </div>
          </PopoverTrigger>
          <PopoverContent
            data-pd-panel=""
            side="top"
            align={big ? "center" : "start"}
            sideOffset={PANEL_GAP}
            onInteractOutside={(e) => {
              // A dialog, sheet or toast opened from the panel is on top of it: not a dismiss.
              const target = e.target instanceof Element ? e.target : null;
              if (target?.closest(OVERLAY_SELECTOR) || document.querySelector(OVERLAY_SELECTOR)) e.preventDefault();
            }}
            // Fixed height, not min/max: the panel must not resize between tabs. min() keeps it inside short viewports.
            className={cn(
              "flex flex-col rounded-2xl border-border/60 bg-background p-0 shadow-2xl",
              big ? "h-[calc(100vh-2rem)] max-h-[56rem] w-[60rem]" : "h-[min(520px,80vh)] w-120",
            )}
          >
            {panel}
          </PopoverContent>
        </Popover>
      )}
    </>
  );
}
