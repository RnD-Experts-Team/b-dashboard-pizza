"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { ArrowLeft, CalendarCheck, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { StoreTasks } from "@/lib/hooks/use-store-tasks";
import { cleaningCounts } from "@/lib/perfect-day/cleaning";
import { todayIso } from "@/lib/perfect-day/dates";
import { buildDayStory } from "@/lib/perfect-day/day-story";
import { areasBehind, buildGroups, filterItems, type BoardFilter } from "@/lib/perfect-day/groups";
import { introStory } from "@/lib/perfect-day/intro";
import { foldSlots, slotsOf } from "@/lib/perfect-day/slots";
import { toGroupedTasks, type GroupedTask } from "@/lib/perfect-day/sort";
import { countsAsDone, displayStatus } from "@/lib/perfect-day/status";
import { summarize } from "@/lib/perfect-day/summary";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { ApprovalTask, ApprovalsApi, DisplayStatus, TaskCategory, TaskInstance } from "@/types/perfect-day.types";
import { AreaChips, BoardToolbar } from "./board-toolbar";
import { CleaningDetail } from "./cleaning-detail";
import { DayIntro, useBuildIn, useDayIntro } from "./intro";
import { DayOverviewMini } from "./overview/day-overview";
import { DayPanel } from "./overview/day-panel";
import { NicknameReveal, useDayNickname } from "./nickname";
import { LeaveTaskView, useAfterLeaveWrite } from "./leave-task";
import { scrollParentOf } from "./scroll-parent";
import { SomethingHappenedView } from "./something-happened/something-happened";
import { TaskDetail } from "./task-detail";
import { TaskGroup } from "./task-group";
import { taskName } from "@/lib/perfect-day/task-name";

/** Where the open task sits side by side with the list (Tailwind `lg`). */
const SPLIT_QUERY = "(min-width: 1024px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
/** Room kept under the right pane so its pinned Done bar never touches the window edge. */
const DETAIL_BOTTOM_GAP_PX = 16;
/** Rows shown by the loading skeleton, per card. */
const SKELETON_ROWS = 3;
const SKELETON_CARDS = 3;

/**
 * Keeps the right pane inside the window: its height is the room from where it
 * starts on screen to the bottom, so the pinned Done bar is always visible,
 * before and after the page scrolls (the shell scrolls `<main>`, not the window,
 * hence the capturing scroll listener).
 */
function useFitToWindow(el: HTMLDivElement | null, active: boolean): number | undefined {
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!active || !el) return undefined;
    const split = window.matchMedia(SPLIT_QUERY);
    const fit = () =>
      setMaxHeight(
        split.matches
          ? Math.max(0, Math.round(window.innerHeight - el.getBoundingClientRect().top - DETAIL_BOTTOM_GAP_PX))
          : undefined,
      );
    fit();
    window.addEventListener("scroll", fit, { capture: true, passive: true });
    window.addEventListener("resize", fit);
    split.addEventListener("change", fit);
    return () => {
      window.removeEventListener("scroll", fit, { capture: true });
      window.removeEventListener("resize", fit);
      split.removeEventListener("change", fit);
    };
  }, [el, active]);
  return maxHeight;
}

/** Below `lg` the open task sits above the list: a task opened from a row further down is brought into view. */
function useShowOpened(el: HTMLDivElement | null, openId: number | null): void {
  useEffect(() => {
    if (!el || openId === null || window.matchMedia(SPLIT_QUERY).matches) return;
    const still = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }, [el, openId]);
}

/**
 * The stacked board swaps its list for the open task and keeps the list mounted, hidden. This
 * keeps the panel's scroll position while the task is open and puts it back on "All tasks",
 * and starts an opened task at its top.
 */
function useListScroll(rootRef: RefObject<HTMLElement | null>, active: boolean, open: boolean): void {
  const saved = useRef(0);
  useLayoutEffect(() => {
    const parent = active ? scrollParentOf(rootRef.current) : null;
    if (!parent) return undefined;
    if (open) {
      parent.scrollTop = 0;
      return undefined;
    }
    parent.scrollTop = saved.current;
    const remember = () => {
      saved.current = parent.scrollTop;
    };
    parent.addEventListener("scroll", remember, { passive: true });
    return () => parent.removeEventListener("scroll", remember);
  }, [rootRef, active, open]);
}

/**
 * How far above the scroller's content edge a stuck group header sits: the scroller's own top padding.
 * Sticking at 0 would leave that padding open, and rows would show through it above the header.
 */
function useStickTop(el: HTMLElement | null): number {
  const [top, setTop] = useState(0);
  useEffect(() => {
    const scroller = scrollParentOf(el);
    if (!scroller) return undefined;
    const measure = () => setTop(Number.parseFloat(getComputedStyle(scroller).paddingTop) || 0);
    measure();
    // The padding changes with the breakpoint, and the scroller resizes with the window.
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [el]);
  return top;
}

/**
 * The ids of the rows that just became done in this view (they were here before, not done, and are now).
 * The set stays until the statuses change again.
 */
function useFreshDone(rows: GroupedTask[]): ReadonlySet<number> {
  const [seen, setSeen] = useState<{ statuses: ReadonlyMap<number, DisplayStatus>; fresh: ReadonlySet<number> }>({
    statuses: new Map(),
    fresh: new Set(),
  });
  const changed = rows.length !== seen.statuses.size || rows.some((row) => seen.statuses.get(row.id) !== row.status);
  if (changed) {
    const fresh = rows.filter((row) => row.status === "done" && seen.statuses.has(row.id) && seen.statuses.get(row.id) !== "done").map((row) => row.id);
    setSeen({ statuses: new Map(rows.map((row) => [row.id, row.status])), fresh: new Set(fresh) });
  }
  return seen.fresh;
}

const asApprovalRow = (task: ApprovalTask): GroupedTask => ({ kind: "task", id: task.id, task, status: "waiting_approval" });

type OverviewState = "loading" | "error" | "ready";

function overviewStateOf(firstLoad: boolean, failed: boolean): OverviewState {
  if (firstLoad) return "loading";
  if (failed) return "error";
  return "ready";
}

interface TaskBoardProps {
  tasks: StoreTasks;
  /** Reports waiting for the viewer's OK: shown as a "To approve" group at the top, for the store shown. */
  approvals?: ApprovalsApi;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  /**
   * stacked: the Screens panel and the floating panel: the small day card, the area chips, the list;
   * an open task takes over the whole body with a back arrow, "Something happened" swaps the panel for its own view.
   * split: the page: the toolbar, the list on the start side, "How the day is going" or the open task on the other.
   */
  layout: "stacked" | "split";
  /**
   * The floating panel: the opening scene the first time a store is entered each day (and in
   * place of the nickname card), and a list that builds itself as it
   * is scrolled. Needs a `data-pd-stage` ancestor for the scene to cover. Looks only; nothing else changes.
   */
  animated?: boolean;
  className?: string;
}

/**
 * The day's tasks as To approve / Late / Due now / Next hour / Later today / Done, with each task's detail.
 * Used by the Screens panel, the floating panel and the Perfect Day page. The area filter and the search
 * live here: the day panel's areas and the toolbar's chips set the same area.
 */
export function TaskBoard({ tasks, approvals, selectedId, onSelect, layout, animated = false, className }: TaskBoardProps) {
  const t = useTranslations("perfectDay");
  const tb = useTranslations("perfectDay.board");
  const { tasks: list, nowMs, cleaning } = tasks;
  const stacked = layout === "stacked";
  const [query, setQuery] = useState("");
  const [area, setArea] = useState<TaskCategory | null>(null);
  const [reporting, setReporting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const afterLeaveWrite = useAfterLeaveWrite(tasks.refetch);
  const now = useMemo(() => new Date(nowMs), [nowMs]);

  const cleaningItems = cleaning.items;
  const cleaningDate = cleaning.date;
  // Cleaning rows (AuditApp) sit among the Data tasks; they count in done / total too.
  const cleaningDay = useMemo(
    () => (cleaning.allowed && cleaningDate ? { items: cleaningItems, date: cleaningDate } : undefined),
    [cleaning.allowed, cleaningItems, cleaningDate],
  );
  const allItems = useMemo(() => toGroupedTasks(list, nowMs, cleaningDay), [list, nowMs, cleaningDay]);
  // The 30-minute checks: one row for a day's slots.
  const items = useMemo(() => foldSlots(allItems, nowMs), [allItems, nowMs]);
  const summary = useMemo(() => summarize(list, nowMs, cleaningDay ? cleaningCounts(cleaningDay.items) : undefined), [list, nowMs, cleaningDay]);
  const store = cleaning.storeCode;
  const approvalTasks = useMemo(() => (approvals && store ? approvals.byStore(store) : []), [approvals, store]);
  const approvalRows = useMemo(() => approvalTasks.map(asApprovalRow), [approvalTasks]);
  const approvalIds = useMemo(() => new Set(approvalTasks.map((task) => task.id)), [approvalTasks]);

  const filter = useMemo<BoardFilter>(() => ({ query, area }), [query, area]);
  const filtering = query.trim() !== "" || area !== null;
  // A report waiting for the viewer's OK sits in To approve, not a second time in Done.
  const groups = useMemo(
    () => buildGroups(filterItems(items.filter((item) => !approvalIds.has(item.id)), filter), filterItems(approvalRows, filter), nowMs),
    [items, approvalIds, approvalRows, filter, nowMs],
  );
  const behind = useMemo(() => areasBehind(items), [items]);
  // A slot opened from the strip is not a row of the list: it is found among all the rows.
  const selected = approvalRows.find((item) => item.id === selectedId) ?? allItems.find((item) => item.id === selectedId) ?? null;
  const freshIds = useFreshDone(items);

  // "Opening cash done · 6 of 12": the list may or may not have caught up with the write when this runs, so the task is counted once either way.
  const latest = useRef({ list, nowMs, summary });
  useEffect(() => {
    latest.current = { list, nowMs, summary };
  });
  const announceDone = (task: TaskInstance) => {
    const current = latest.current;
    const row = current.list.find((item) => item.id === task.id);
    const counted = !!row && countsAsDone(displayStatus(row, current.nowMs));
    toast.success(t("toast.doneCount", { name: taskName(task), done: current.summary.done + (counted ? 0 : 1), total: current.summary.total }));
  };
  // A callback ref: the pane mounts only after the first load, and the fit must start then.
  const [paneEl, setPaneEl] = useState<HTMLDivElement | null>(null);
  const paneMaxHeight = useFitToWindow(paneEl, !stacked);
  useShowOpened(paneEl, selected?.id ?? null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [boardEl, setBoardEl] = useState<HTMLDivElement | null>(null);
  const setRoot = useCallback((el: HTMLDivElement | null) => {
    rootRef.current = el;
    setBoardEl(el);
  }, []);
  const stick = { "--group-stick": `${-useStickTop(boardEl)}px` } as CSSProperties;
  useListScroll(rootRef, stacked, selected !== null);

  const toggle = (id: number) => onSelect(id === selectedId ? null : id);
  const openReport = () => setReporting(true);

  const detail = (item: GroupedTask) => {
    if (item.kind === "cleaning") {
      return <CleaningDetail row={item} nowMs={nowMs} cleaning={cleaning} onClose={() => onSelect(null)} />;
    }
    const waiting = approvals && approvalIds.has(item.id) ? approvalTasks.find((task) => task.id === item.id) : undefined;
    return (
      <TaskDetail
        task={waiting ?? item.task}
        status={waiting ? "waiting_approval" : item.status}
        slots={slotsOf(item.task, list)}
        nowMs={nowMs}
        tasks={tasks}
        onOpenTask={(id) => onSelect(id)}
        narrow={stacked}
        decide={
          waiting && approvals
            ? { approve: () => approvals.approve(waiting), reject: (reason) => approvals.reject(waiting, reason) }
            : undefined
        }
        onDone={announceDone}
      />
    );
  };

  const firstLoad = tasks.loading && list.length === 0;
  const failed = !!tasks.error && list.length === 0;
  const isToday = tasks.date === todayIso();
  const busy = selected !== null || leaving || reporting;
  const day = {
    rows: allItems,
    store,
    date: tasks.date,
    isToday,
    ready: !firstLoad && !failed && (!cleaning.allowed || cleaning.updatedAt !== null || !!cleaning.error),
  };
  // A task to approve may still be on its way when the panel opens on it. An id found nowhere (another store's, yesterday's) opens nothing.
  const opening = selectedId !== null && !!approvals?.loading;
  const form = leaving ? "leaving" : reporting ? "reporting" : null;
  const intro = useDayIntro({ ...day, view: form ?? (selected ? `task:${selected.id}` : null), opening, enabled: animated });
  const introOn = intro.phase === "playing" || intro.phase === "landing";
  const scene = introOn ? "record" : intro.phase === "skipped" ? "wait" : undefined;
  const nickname = useDayNickname({ ...day, busy, scene, onShow: animated ? intro.play : undefined });
  const listLoading = firstLoad || intro.holding;
  useBuildIn(boardEl, animated && !listLoading && !intro.covering);
  const oldestLate = nickname.revealed ? buildDayStory(list, nowMs).why.oldest : null;
  const openLate = oldestLate ? () => onSelect(oldestLate.task.id) : undefined;
  const reveal = nickname.revealed && (
    <NicknameReveal key={nickname.revealed} name={nickname.revealed} late={summary.late} done={summary.done} total={summary.total} onOpenLate={openLate} onDismiss={nickname.dismiss} />
  );
  const overview = {
    tasks: list,
    now,
    state: overviewStateOf(listLoading, failed),
    onRetry: () => void tasks.refetch(),
    area,
    onAreaChange: setArea,
    onOpenTask: (id: number) => onSelect(id),
    cleaning: cleaningDay,
    nickname: nickname.name ? { name: nickname.name, late: summary.late, onReveal: () => (animated && nickname.name ? intro.play(nickname.name) : nickname.reveal()) } : undefined,
  };

  if (stacked && leaving && store) {
    return <LeaveTaskView store={store} onChanged={afterLeaveWrite} onBack={() => setLeaving(false)} />;
  }

  if (stacked && reporting) {
    return (
      <SomethingHappenedView
        tasks={list}
        reportIt={tasks.reportIt}
        storeId={store}
        report={tasks.report}
        cancel={tasks.cancel}
        onCreated={(task) => {
          setReporting(false);
          onSelect(task.id);
        }}
        onBack={() => setReporting(false)}
      />
    );
  }

  /** One quiet line when something could not be refreshed or read; the rest of the list is unaffected. */
  const staleNotice = tasks.error && list.length > 0 && tasks.updatedAt !== null && (
    <p role="status" className="text-[11px] text-muted-foreground">
      {tb("stale", { time: clockTime(new Date(tasks.updatedAt).toISOString()) })} ·{" "}
      <button type="button" onClick={() => void tasks.refetch()} className="underline-offset-2 hover:text-foreground hover:underline">
        {t("retry")}
      </button>
    </p>
  );
  const cleaningNotice = cleaning.allowed && cleaning.error && (
    <p role="status" className="text-[11px] text-muted-foreground">
      {t("cleaning.loadFailed")} ·{" "}
      <button type="button" onClick={() => void cleaning.refetch()} className="underline-offset-2 hover:text-foreground hover:underline">
        {t("cleaning.retry")}
      </button>
    </p>
  );

  const hasAnything = items.length > 0 || approvalRows.length > 0;

  const listBody = () => {
    if (listLoading) {
      return (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: SKELETON_CARDS }, (_, card) => (
            <div key={card} className="overflow-clip rounded-xl border border-border bg-card">
              <Skeleton className="h-7 w-full rounded-none" />
              {Array.from({ length: SKELETON_ROWS }, (_, row) => (
                <Skeleton key={row} className="m-2 h-7 rounded-md" />
              ))}
            </div>
          ))}
        </div>
      );
    }
    if (failed) {
      return (
        <div className="space-y-2 rounded-xl border border-dashed border-border py-8 text-center">
          <p role="alert" className="text-xs text-destructive">
            {tasks.error?.message}
          </p>
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => void tasks.refetch()}>
            {t("retry")}
          </Button>
        </div>
      );
    }
    if (groups.length === 0) {
      const filtered = hasAnything && filtering;
      return (
        <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
          {!filtered && isToday && <CalendarCheck className="size-4" aria-hidden="true" />}
          <p>{filtered ? tb("noMatch") : t(isToday ? "noTasksToday" : "empty")}</p>
          {filtered && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setQuery("");
                setArea(null);
              }}
            >
              {tb("clearFilters")}
            </Button>
          )}
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {groups.map((view) => (
          <TaskGroup
            key={view.key}
            view={view}
            nowMs={nowMs}
            selectedId={selectedId}
            stacked={stacked}
            freshIds={freshIds}
            onSelect={toggle}
          />
        ))}
      </div>
    );
  };

  if (stacked) {
    return (
      <div ref={setRoot} style={stick} className={cn(className, intro.covering && "invisible")}>
        {reveal}
        {introOn && intro.name && boardEl && (
          <DayIntro
            name={intro.name}
            // The whole day, whatever the list is filtered to.
            story={introStory(buildGroups(items.filter((item) => !approvalIds.has(item.id)), approvalRows, nowMs))}
            late={summary.late}
            now={now}
            landing={intro.phase === "landing"}
            board={boardEl}
            onLand={intro.land}
            onEnd={intro.end}
            onOpenTask={(id) => {
              intro.close();
              onSelect(id);
            }}
          />
        )}
        {selected && (
          <div className="space-y-3">
            <Button type="button" variant="ghost" size="xs" className="-ms-2 gap-1 text-muted-foreground" onClick={() => onSelect(null)}>
              <ArrowLeft className="rtl:rotate-180" aria-hidden="true" />
              {tb("allTasks")}
            </Button>
            {detail(selected)}
          </div>
        )}
        <div className={cn("space-y-3", selected && "hidden")}>
          <div data-build="card">
            <DayOverviewMini {...overview} onSomethingHappened={openReport} onLeaveTask={store ? () => setLeaving(true) : undefined} />
          </div>
          <AreaChips areas={behind} active={area} onChange={setArea} />
          {staleNotice}
          {cleaningNotice}
          {listBody()}
        </div>
      </div>
    );
  }

  const backToDay = (
    <Button type="button" variant="ghost" size="xs" className="-ms-2 mb-2 gap-1 text-muted-foreground" onClick={() => onSelect(null)}>
      <ArrowLeft className="rtl:rotate-180" aria-hidden="true" />
      {tb("backToDay")}
    </Button>
  );

  return (
    <div ref={setRoot} style={stick} className={cn("space-y-3", className)}>
      {reveal}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <BoardToolbar query={query} onQueryChange={setQuery} behind={behind} area={area} onAreaChange={setArea} />
        </div>
        {tasks.refreshing && <RefreshCw className="size-3 shrink-0 animate-spin text-muted-foreground" aria-label={t("refreshing")} />}
      </div>
      {(staleNotice || cleaningNotice) && (
        <div className="space-y-1">
          {staleNotice}
          {cleaningNotice}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]">
        <div className="min-w-0">{listBody()}</div>
        <div ref={setPaneEl} style={{ maxHeight: paneMaxHeight }} className="min-w-0 max-lg:order-first lg:sticky lg:top-2 lg:self-start lg:overflow-y-auto">
          {selected ? (
            // No card around it: the task's own header is the frame.
            <div>
              {backToDay}
              {detail(selected)}
            </div>
          ) : (
            <DayPanel {...overview} />
          )}
        </div>
      </div>
    </div>
  );
}
