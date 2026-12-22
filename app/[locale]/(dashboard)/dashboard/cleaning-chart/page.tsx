"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  CalendarDays,
  ClipboardList,
  Grid3x3,
  FileBarChart,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Store,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useCleaningTasks, useCleaningEvaluation, todayIso } from "@/lib/hooks/use-cleaning";
import { usePeriodOptions } from "@/lib/hooks/use-cleaning-periods";
import { useCleaningStore } from "@/lib/store/cleaning.store";
import { useCleaningActionStore } from "@/lib/store/cleaning-action.store";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { useAuthStore } from "@/lib/auth/auth.store";
import {
  canAccessCleaningTab,
  canDeclareCleaningNotDone,
  canEvaluateCleaning,
  canReopenCleaningEvaluation,
  canManageCleaningSettings,
  canReadCleaningFeedback,
  canViewCleaningStoreTask,
  canWriteCleaningFeedback,
  type CleaningTabId,
} from "@/lib/auth/cleaning-access";
import { cleaningService, CleaningError } from "@/lib/api/services/cleaning.service";
import type {
  ChartCell,
  ChartVerdict,
  ChartLockReason,
  CompleteTaskPayload,
  DeclareNotDonePayload,
  EvaluationGrid as Grid,
  PeriodType,
} from "@/types/cleaning.types";
import {
  countByStatus,
  matchesStatusFilter,
  type DueStatusFilter,
} from "@/lib/cleaning/status";
import { useFeedbackUnreadCount } from "@/lib/hooks/use-cleaning-feedback";
import {
  DueList,
  TasksList,
  CreateTaskDialog,
  EvaluationGrid,
  ReportsView,
  MyStoreResults,
  CleaningErrorState,
  FeedbackTab,
  AssignTab,
  StorePicker,
  PeriodPicker,
  DueSkeleton,
  TasksSkeleton,
  EvaluationSkeleton,
  ReportsSkeleton,
  type StoreOption,
} from "@/components/cleaning";

/** Deep-link context (Manager Hub → "Open in Cleaning Chart"). */
interface TabLinkContext {
  dueDate: string | null;
  dueTaskId: number | null;
}

/** A graded task to show in the Evaluation tab (Due list → "View in Evaluation"). */
interface EvaluationFocus {
  storeId: number;
  taskId: number;
  periodType: PeriodType;
  periodKey: string;
}

/** What a tab can ask of the page around it. */
interface TabNav {
  /** Undefined when this user has no Evaluation tab to open. */
  openEvaluation?: (focus: EvaluationFocus) => void;
  evaluationFocus: EvaluationFocus | null;
  clearEvaluationFocus: () => void;
}

const TAB_DEFS: {
  id: CleaningTabId;
  labelKey: string;
  icon: LucideIcon;
  render: (link: TabLinkContext, nav: TabNav) => React.ReactNode;
}[] = [
  {
    id: "due",
    labelKey: "due",
    icon: CalendarDays,
    render: (link, nav) => (
      <DueTab
        initialDate={link.dueDate}
        highlightTaskId={link.dueTaskId}
        onOpenEvaluation={nav.openEvaluation}
      />
    ),
  },
  { id: "assign", labelKey: "assign", icon: UserCheck, render: () => <AssignTab /> },
  { id: "tasks", labelKey: "tasks", icon: ClipboardList, render: () => <TasksTab /> },
  {
    id: "evaluation",
    labelKey: "evaluation",
    icon: Grid3x3,
    render: (_link, nav) => (
      <EvaluationTab focus={nav.evaluationFocus} onFocusHandled={nav.clearEvaluationFocus} />
    ),
  },
  { id: "reports", labelKey: "reports", icon: FileBarChart, render: () => <ReportsTab /> },
  { id: "my-store", labelKey: "myStore", icon: Store, render: () => <MyStoreResults /> },
  { id: "feedback", labelKey: "feedback", icon: MessageSquare, render: () => <FeedbackTab /> },
];

export default function CleaningChartPage() {
  return (
    <Suspense fallback={<DueSkeleton />}>
      <CleaningChartScreen />
    </Suspense>
  );
}

function CleaningChartScreen() {
  const t = useTranslations("cleaningChart");
  // ?tab=due&date=YYYY-MM-DD&task=ID — read once on arrival; the tabs and the
  // date picker own the view after that.
  const searchParams = useSearchParams();
  const [link] = useState<TabLinkContext & { tab: CleaningTabId | null }>(() => {
    const rawTab = searchParams.get("tab");
    const rawDate = searchParams.get("date") ?? "";
    const rawTask = searchParams.get("task") ?? "";
    return {
      tab: TAB_DEFS.some((d) => d.id === rawTab) ? (rawTab as CleaningTabId) : null,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null,
      dueTaskId: /^\d+$/.test(rawTask) ? Number(rawTask) : null,
    };
  });
  const { selectedStore } = useSelectedStoreStore();
  const { overviewStores, canAccessRoute, hasAnyRole, hasAuthRule, authRules } = useAuthStore();
  const effectiveStoreId = selectedStore?.id ?? overviewStores?.[0]?.id;

  // `authRules` is in the deps on purpose: the rules arrive after the page
  // mounts, and the (stable) store functions alone would not re-run this.
  const visibleTabs = useMemo(
    () =>
      TAB_DEFS.filter((tab) =>
        canAccessCleaningTab(tab.id, { canAccessRoute, hasAnyRole, hasAuthRule }, effectiveStoreId)
      ),
    [canAccessRoute, hasAnyRole, hasAuthRule, authRules, effectiveStoreId]
  );

  // Unread feedback for the dashboard's selected store - drawn on the Feedback
  // tab's label, so a manager sees it without opening the tab. Only asked for
  // someone who can read feedback (no 403 on every page open just for a badge).
  const feedbackStoreId = effectiveStoreId != null ? Number(effectiveStoreId) : null;
  const showsFeedbackTab = visibleTabs.some((tab) => tab.id === "feedback");
  const feedbackUnread = useFeedbackUnreadCount(
    feedbackStoreId != null && Number.isFinite(feedbackStoreId) ? feedbackStoreId : null,
    showsFeedbackTab &&
      canReadCleaningFeedback({ canAccessRoute, hasAnyRole }, effectiveStoreId)
  );

  const [activeTab, setActiveTab] = useState<CleaningTabId>(link.tab ?? "due");

  // Due list → Evaluation: the verdict a row just got lives in ONE period
  // (daily/hourly tasks per day, weekly/monthly per week), so the link carries
  // that period with it. Asking for the grid here, before the tab mounts, makes
  // the Evaluation tab open straight on it instead of on whatever it showed last.
  const [evaluationFocus, setEvaluationFocus] = useState<EvaluationFocus | null>(null);
  const clearEvaluationFocus = useCallback(() => setEvaluationFocus(null), []);
  const canOpenEvaluation = visibleTabs.some((tab) => tab.id === "evaluation");
  const openEvaluation = useCallback((focus: EvaluationFocus) => {
    void useCleaningStore.getState().fetchGrid(focus.periodType, focus.periodKey);
    setEvaluationFocus(focus);
    setActiveTab("evaluation");
  }, []);
  const tabNav: TabNav = {
    openEvaluation: canOpenEvaluation ? openEvaluation : undefined,
    evaluationFocus,
    clearEvaluationFocus,
  };

  // If the active tab becomes hidden (e.g. permissions load after mount, or the
  // selected store changes what's scoped-accessible), fall back to the first
  // tab the user can actually see.
  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [visibleTabs, activeTab]);

  // A "cleaning_evaluation_ready" notification click lands here — jump straight
  // to My Store with the exact period the notification is about, instead of
  // whatever period happens to be current.
  const pendingCleaningAction = useCleaningActionStore((s) => s.pendingCleaningAction);
  const clearPendingCleaningAction = useCleaningActionStore((s) => s.clearPendingCleaningAction);
  const fetchGrid = useCleaningStore((s) => s.fetchGrid);
  useEffect(() => {
    if (!pendingCleaningAction) return;
    if (visibleTabs.some((tab) => tab.id === "my-store")) {
      setActiveTab("my-store");
      void fetchGrid(pendingCleaningAction.periodType, pendingCleaningAction.periodKey);
      toast.success(
        t("page.openedFromNotification", {
          store: pendingCleaningAction.store ?? t("page.openedFromNotificationFallbackStore"),
          period: pendingCleaningAction.periodKey,
        })
      );
    }
    clearPendingCleaningAction();
  }, [pendingCleaningAction, visibleTabs, fetchGrid, clearPendingCleaningAction, t]);

  return (
    // pb-24: the floating Debrief button sits over the bottom-end corner, so the
    // last rows' buttons need room to scroll out from under it.
    <div className="space-y-6 pb-24">
      <PageHeader title={t("page.title")} description={t("page.description")} />

      {visibleTabs.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("page.noAccessTitle")}</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              {t("page.noAccessDescription")}
            </p>
          </div>
        </div>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as CleaningTabId)}
          className="w-full"
        >
          <div className="-mx-1 overflow-x-auto px-1">
            <TabsList className="h-auto w-max flex-nowrap gap-1 p-1">
              {visibleTabs.map((tab) => (
                <TabsTrigger key={tab.id} value={tab.id} className="gap-2 whitespace-nowrap">
                  <tab.icon className="h-4 w-4" />
                  <span>{t(`tabs.${tab.labelKey}`)}</span>
                  {tab.id === "feedback" && feedbackUnread > 0 && (
                    <span
                      className="rounded-full bg-primary px-1.5 text-[10px] font-semibold tabular-nums text-primary-foreground"
                      aria-label={t("feedback.inbox.unreadCount", { count: feedbackUnread })}
                    >
                      {feedbackUnread}
                    </span>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {visibleTabs.map((tab) => (
            <TabsContent key={tab.id} value={tab.id} className="mt-4">
              {tab.render(link, tabNav)}
            </TabsContent>
          ))}
        </Tabs>
      )}
    </div>
  );
}

/* ── Due Today ── */
function DueTab({
  initialDate = null,
  highlightTaskId = null,
  onOpenEvaluation,
}: {
  initialDate?: string | null;
  highlightTaskId?: number | null;
  onOpenEvaluation?: (focus: EvaluationFocus) => void;
} = {}) {
  const t = useTranslations("cleaningChart");
  // Same store list the sidebar's own switcher uses (overviewStores, loaded once
  // at login from /auth/general-overview) — already scoped to whatever stores
  // THIS user can access (e.g. a store manager's 2 assigned stores), unlike
  // storeService.getStores() which lists every company store regardless of role.
  const { overviewStores, canAccessRoute, hasAnyRole, hasAuthRule } = useAuthStore();
  const { selectedStore } = useSelectedStoreStore();
  const { dueData, dueLoading, dueError, fetchDue, setChartCell } = useCleaningStore();

  const [store, setStore] = useState<StoreOption | null>(null);
  const [date, setDate] = useState<string>(initialDate ?? todayIso());
  // `done_late` is done, so the "Done" filter includes it (shown with an amber
  // "late" mark in the row). "Can't do" is its own filter, offered only when used.
  const [status, setStatus] = useState<DueStatusFilter>("all");

  const canEvaluate = canEvaluateCleaning({ canAccessRoute });
  // Auditors can send a message about a task straight from its row.
  const canSendFeedback = store
    ? canWriteCleaningFeedback({ canAccessRoute, hasAuthRule }, String(store.id))
    : false;

  /**
   * A chart verdict belongs to a PERIOD, and which period is right depends on
   * how often the task is due:
   *
   *  - daily / hourly → the `date` period for the day on screen, so each day
   *    is its own cell (gradable once per day, and locked until the store
   *    logs it that day).
   *  - weekly / monthly → the `week` period containing that day. A monthly
   *    task like "dough racks" spans weeks; pinning its verdict to one day
   *    would hide it from the weekly grid where it's actually reviewed.
   *
   * A date key needs no server lookup — the key IS the date. A WEEK key does:
   * its accounting-calendar numbering diverges from ISO weeks, so it always
   * comes from the server's own period list (migration guide §4).
   */
  const { options: weekOptions } = usePeriodOptions("week");
  const weekForDate = useMemo(
    () => weekOptions.find((o) => date >= o.from && date <= o.to) ?? null,
    [weekOptions, date]
  );
  const usesDatePeriod = useCallback(
    (taskId: number) => {
      const frequency = (dueData?.items ?? []).find((i) => i.taskId === taskId)?.frequency;
      return frequency === "daily" || frequency === "hourly";
    },
    [dueData]
  );

  /**
   * Both grids this page grades into — fetched here rather than read from the
   * shared store, so browsing Due dates never hijacks the period the
   * Evaluation tab is working in. They supply the already-graded verdicts and
   * the completion locks (guide §1-2), so a row can disable and explain
   * before a doomed click rather than after a 422.
   */
  const [dateGrid, setDateGrid] = useState<Grid | null>(null);
  const [weekGrid, setWeekGrid] = useState<Grid | null>(null);
  // Stepping through dates fires overlapping fetches; without this, a slow
  // response for an earlier date can land last and show that day's locks
  // under the current one.
  const dueGridRequest = useRef(0);
  const loadDueGrids = useCallback(async () => {
    const token = ++dueGridRequest.current;
    const [dateRes, weekRes] = await Promise.allSettled([
      cleaningService.getEvaluations("date", date),
      weekForDate
        ? cleaningService.getEvaluations("week", weekForDate.key)
        : Promise.resolve(null),
    ]);
    if (token !== dueGridRequest.current) return;
    // Non-fatal on failure: the row falls back to reactive 422 detection.
    setDateGrid(dateRes.status === "fulfilled" ? dateRes.value : null);
    setWeekGrid(weekRes.status === "fulfilled" ? weekRes.value : null);
  }, [date, weekForDate]);

  useEffect(() => {
    void loadDueGrids();
  }, [loadDueGrids]);

  // Completing/uncompleting is exactly what clears or creates a lock, so the
  // grids this page reads its locks from have to be reloaded alongside the due
  // list — otherwise the lock from a moment ago survives the completion that
  // just cleared it.
  const completeTaskAndRefreshLock = useCallback(
    async (storeId: number, taskId: number, payload: CompleteTaskPayload) => {
      await useCleaningStore.getState().completeTask(storeId, taskId, payload);
      await loadDueGrids();
    },
    [loadDueGrids]
  );
  // Declaring "Can't do" UNLOCKS the task's evaluation cell (the auditor now has
  // something to judge), so the grids are reloaded just like after a completion.
  const declareNotDoneAndRefreshLock = useCallback(
    async (storeId: number, taskId: number, payload: DeclareNotDonePayload) => {
      await useCleaningStore.getState().declareNotDone(storeId, taskId, payload);
      await loadDueGrids();
    },
    [loadDueGrids]
  );
  const uncompleteTaskAndRefreshLock = useCallback(
    async (storeId: number, taskId: number, date: string) => {
      await useCleaningStore.getState().uncompleteTask(storeId, taskId, date);
      await loadDueGrids();
    },
    [loadDueGrids]
  );

  const evaluateForTask = useCallback(
    async (storeId: number, taskId: number, verdict: ChartVerdict | "empty") => {
      const byDate = usesDatePeriod(taskId);
      if (!byDate && !weekForDate) {
        toast.error(t("due.toasts.noPeriodForWeek"));
        return;
      }
      await setChartCell(
        storeId,
        taskId,
        verdict,
        byDate
          ? { periodType: "date", periodKey: date }
          : { periodType: "week", periodKey: weekForDate!.key }
      );
      await loadDueGrids();
    },
    [usesDatePeriod, weekForDate, date, setChartCell, loadDueGrids, t]
  );

  /** Opens the Evaluation tab on the very period this row's verdict lives in. */
  const openEvaluationFor = useMemo(() => {
    if (!onOpenEvaluation || !store) return undefined;
    return (taskId: number) => {
      const byDate = usesDatePeriod(taskId);
      if (!byDate && !weekForDate) {
        toast.error(t("due.toasts.noPeriodForWeek"));
        return;
      }
      onOpenEvaluation({
        storeId: store.id,
        taskId,
        periodType: byDate ? "date" : "week",
        periodKey: byDate ? date : weekForDate!.key,
      });
    };
  }, [onOpenEvaluation, store, usesDatePeriod, weekForDate, date, t]);

  /** Reads each task from whichever grid actually holds its verdict. */
  const cellsForThisStore = useMemo(() => {
    const pick = (grid: Grid | null) =>
      store ? grid?.rows.find((r) => r.storeId === store.id) ?? null : null;
    const out: { taskId: number; cell: ChartCell }[] = [];
    for (const [row, wantDate] of [
      [pick(dateGrid), true],
      [pick(weekGrid), false],
    ] as const) {
      if (!row) continue;
      for (const cells of Object.values(row.chart)) {
        for (const cell of cells) {
          if (usesDatePeriod(cell.taskId) === wantDate) out.push({ taskId: cell.taskId, cell });
        }
      }
    }
    return out;
  }, [dateGrid, weekGrid, store, usesDatePeriod]);

  const evaluatedVerdicts = useMemo(() => {
    const map: Record<number, ChartVerdict> = {};
    for (const { taskId, cell } of cellsForThisStore) {
      if (cell.verdict) map[taskId] = cell.verdict;
    }
    return map;
  }, [cellsForThisStore]);
  // Only entries for a currently-locked task are included; an absent entry
  // means either the task is editable, or the grid hasn't loaded yet
  // (DueList's own reactive fallback covers that gap).
  const lockedTaskReasons = useMemo(() => {
    const map: Record<number, ChartLockReason> = {};
    for (const { taskId, cell } of cellsForThisStore) {
      if (cell.evaluable === false && cell.lockReason) map[taskId] = cell.lockReason;
    }
    return map;
  }, [cellsForThisStore]);

  const options: StoreOption[] = useMemo(
    () =>
      (overviewStores ?? []).map((s) => ({
        id: Number(s.id),
        code: s.storeId ?? s.id,
        name: s.name,
      })),
    [overviewStores]
  );

  // The due endpoint does not always carry a task's description (user report,
  // 2026-12-14: "never shown"). The task catalogue always has it, so when any
  // row on screen has none we read the catalogue ONCE, quietly — a role that
  // may not read it just keeps what the due items said. Local state, not the
  // shared store, so a refused call never paints an error on the Tasks tab.
  const [catalogueDescriptions, setCatalogueDescriptions] = useState<Record<number, string>>({});
  const catalogueAsked = useRef(false);
  const dueItems = dueData?.items;
  useEffect(() => {
    if (catalogueAsked.current || !dueItems?.some((i) => !i.description)) return;
    catalogueAsked.current = true;
    void cleaningService
      .listTasks()
      .then((rows) => {
        const map: Record<number, string> = {};
        for (const task of rows) if (task.description?.trim()) map[task.id] = task.description.trim();
        setCatalogueDescriptions(map);
      })
      .catch(() => {
        /* no access to the catalogue — nothing to add */
      });
  }, [dueItems]);

  const allItems = useMemo(
    () =>
      (dueItems ?? []).map((i) =>
        i.description?.trim() || !catalogueDescriptions[i.taskId]
          ? i
          : { ...i, description: catalogueDescriptions[i.taskId] }
      ),
    [dueItems, catalogueDescriptions]
  );
  const counts = useMemo(() => countByStatus(allItems), [allItems]);

  const visibleItems = useMemo(
    () => (status === "all" ? allItems : allItems.filter((i) => matchesStatusFilter(i.status, status))),
    [allItems, status]
  );

  // Default to the globally-selected store, else the first store in the list.
  useEffect(() => {
    if (store) return;
    if (selectedStore) {
      setStore({
        id: Number(selectedStore.id),
        code: selectedStore.storeId,
        name: selectedStore.name,
      });
    } else if (options.length > 0) {
      setStore(options[0]);
    }
  }, [store, selectedStore, options]);

  useEffect(() => {
    if (store) fetchDue(store.id, date);
  }, [store?.id, date, fetchDue]);

  const refetch = useCallback(() => {
    if (store) fetchDue(store.id, date);
  }, [store, date, fetchDue]);

  // "Can't do" only gets a filter once something has been declared (or while it
  // is the one selected), so a store that never uses it sees the same four as before.
  const STATUS_TABS: { key: DueStatusFilter; labelKey: string }[] = [
    { key: "all", labelKey: "statusAll" },
    { key: "pending", labelKey: "statusPending" },
    { key: "done", labelKey: "statusDone" },
    { key: "overdue", labelKey: "statusOverdue" },
    ...(counts.not_done > 0 || status === "not_done"
      ? [{ key: "not_done" as const, labelKey: "statusNotDone" }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* Actions row — flat toolbar, matches the app pattern */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StorePicker
            options={options}
            value={store?.id ?? null}
            onChange={setStore}
            loading={options.length === 0}
          />
          <DatePicker value={date} onChange={setDate} className="w-full sm:w-40" />
        </div>
        <Button
          variant="outline"
          size="icon"
          onClick={refetch}
          disabled={dueLoading || !store}
          aria-label={t("due.refreshLabel")}
        >
          <RefreshCw className={cn("h-4 w-4", dueLoading && "animate-spin")} />
        </Button>
      </div>

      {/* Status segmented filter with counts */}
      <div className="flex w-full gap-1 rounded-lg border bg-muted/40 p-1 sm:w-auto sm:self-start">
        {STATUS_TABS.map((statusTab) => (
          <button
            key={statusTab.key}
            type="button"
            onClick={() => setStatus(statusTab.key)}
            className={cn(
              "inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium transition-colors sm:flex-none sm:px-3",
              status === statusTab.key
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <span className="truncate">{t(`due.${statusTab.labelKey}`)}</span>
            <span
              className={cn(
                "shrink-0 rounded-full px-1.5 text-xs tabular-nums",
                status === statusTab.key ? "bg-muted" : "bg-muted/60"
              )}
            >
              {counts[statusTab.key]}
            </span>
          </button>
        ))}
      </div>

      {!store ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
          <Store className="h-8 w-8 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("page.noStoreTitle")}</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              {t("page.noStoreDescription")}
            </p>
          </div>
        </div>
      ) : (
        <>
          {dueLoading && !dueData && <DueSkeleton />}
          {dueError && !dueData && <CleaningErrorState error={dueError} onRetry={refetch} />}
          {dueData && (
            <DueList
              storeId={store.id}
              storeCode={store.code}
              date={date}
              items={visibleItems}
              onComplete={completeTaskAndRefreshLock}
              onUncomplete={uncompleteTaskAndRefreshLock}
              // "Can't do" is offered only to someone the rules (or their role) let
              // declare for THIS store — not to everyone who can see the list.
              onDeclareNotDone={
                canDeclareCleaningNotDone({ canAccessRoute, hasAnyRole }, String(store.id))
                  ? declareNotDoneAndRefreshLock
                  : undefined
              }
              canEvaluate={canEvaluate}
              onEvaluate={evaluateForTask}
              evaluatedVerdicts={evaluatedVerdicts}
              onOpenEvaluation={openEvaluationFor}
              lockedTaskReasons={lockedTaskReasons}
              highlightTaskId={date === initialDate ? highlightTaskId : null}
              canSendFeedback={canSendFeedback}
              storeName={store.name}
              // The task name opens its whole record for THIS store (no new
              // permission — the same per-store `cleaning specialist`).
              canOpenTask={canViewCleaningStoreTask({ canAccessRoute, hasAnyRole }, String(store.id))}
            />
          )}
        </>
      )}
    </div>
  );
}

/* ── Tasks ── */
function TasksTab() {
  const t = useTranslations("cleaningChart");
  const { tasks, tasksLoading, tasksError, refetch, createTask, updateTask, deleteTask } =
    useCleaningTasks();
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" onClick={refetch} disabled={tasksLoading}>
          <RefreshCw className={cn("me-2 h-4 w-4", tasksLoading && "animate-spin")} />
          {t("common.refresh")}
        </Button>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="me-2 h-4 w-4" />
          {t("tasks.createTask")}
        </Button>
      </div>

      {tasksLoading && tasks.length === 0 && <TasksSkeleton />}
      {tasksError && tasks.length === 0 && (
        <CleaningErrorState error={tasksError} onRetry={refetch} />
      )}
      {(!tasksLoading || tasks.length > 0) && !tasksError && (
        <TasksList tasks={tasks} onUpdateTask={updateTask} onDeleteTask={deleteTask} />
      )}

      <CreateTaskDialog open={createOpen} onOpenChange={setCreateOpen} onCreate={createTask} />
    </div>
  );
}

/* ── Evaluation ── */
function EvaluationTab({
  focus = null,
  onFocusHandled,
}: {
  /** Set when the auditor came from a Due row's "View in Evaluation" link. */
  focus?: EvaluationFocus | null;
  onFocusHandled?: () => void;
} = {}) {
  const t = useTranslations("cleaningChart");
  const { canAccessRoute } = useAuthStore();
  const canReopen = canReopenCleaningEvaluation({ canAccessRoute });
  const canManageSettings = canManageCleaningSettings({ canAccessRoute });
  const {
    grid,
    gridLoading,
    gridError,
    periodType,
    periodKey,
    fetchGrid,
    setItemCell,
    setChartCell,
    addInspectionItem,
    removeInspectionItem,
    updateInspectionItemWeight,
    allocateWeight,
    deleteAllocation,
    copyAllocation,
    removeAllocations,
    finalizeStore,
    reopenStore,
  } = useCleaningEvaluation();
  const refreshGrid = useCleaningStore((s) => s.refreshGrid);

  // Radix unmounts inactive tab content, so this remounts every time the
  // Evaluation tab is opened — but the shared store still holds a grid and
  // a resolved period, and `useCleaningEvaluation`'s own effect only fetches
  // when there ISN'T a period yet. So nothing ever refetched: grading done
  // on the Due tab (or by another auditor) stayed invisible until a manual
  // page refresh. Fire once per open.
  const refreshedOnOpen = useRef(false);
  useEffect(() => {
    if (refreshedOnOpen.current || !periodKey) return;
    refreshedOnOpen.current = true;
    // Coming from a Due row, the page already asked for that period's grid.
    if (focus) return;
    void fetchGrid(periodType, periodKey);
  }, [periodType, periodKey, fetchGrid, focus]);

  // The link's period is asked for before this tab mounts, but until that
  // answer lands the store still holds the previous period's grid — drawing it
  // (and scrolling inside it) would show the wrong days. Wait for the match.
  const focusReady =
    focus != null &&
    !gridLoading &&
    grid != null &&
    periodType === focus.periodType &&
    periodKey === focus.periodKey;
  const waitingForFocus = focus != null && !focusReady && !gridError;

  if ((gridLoading && !grid) || waitingForFocus) return <EvaluationSkeleton />;
  if (gridError && (!grid || focus))
    return (
      <CleaningErrorState
        error={gridError}
        onRetry={() => fetchGrid(focus?.periodType ?? periodType, focus?.periodKey ?? periodKey)}
      />
    );
  if (!grid)
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
        <Grid3x3 className="h-8 w-8 text-muted-foreground" />
        <div className="space-y-1">
          <p className="text-sm font-medium">{t("page.noEvaluationTitle")}</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            {t("page.noEvaluationDescription")}
          </p>
        </div>
      </div>
    );

  return (
    <EvaluationGrid
      grid={grid}
      periodType={periodType}
      periodKey={periodKey}
      onLoadPeriod={fetchGrid}
      onSetItemCell={setItemCell}
      onSetChartCell={setChartCell}
      onAddItem={addInspectionItem}
      onRemoveItem={removeInspectionItem}
      onUpdateItemWeight={updateInspectionItemWeight}
      onFinalize={finalizeStore}
      canReopen={canReopen}
      onReopen={reopenStore}
      onAllocateWeight={allocateWeight}
      onDeleteAllocation={deleteAllocation}
      onCopyAllocation={copyAllocation}
      onRemoveAllocations={removeAllocations}
      onRefetchGrid={() => fetchGrid(periodType, periodKey)}
      onRefreshGrid={() => refreshGrid(periodType, periodKey)}
      canManageSettings={canManageSettings}
      focusCell={focusReady && focus ? { storeId: focus.storeId, taskId: focus.taskId } : null}
      onFocusHandled={onFocusHandled}
    />
  );
}

/* ── Reports (own fetch via /reports/data, own period — independent of Evaluation) ── */
function ReportsTab() {
  const [periodType, setPeriodType] = useState<PeriodType>("week");
  // Empty until `PeriodPicker` resolves the server's current period for this
  // type (see the migration guide §4 — never computed locally). The fetch
  // effect below waits for a non-empty key before calling the API, since an
  // empty `period_key` is rejected upstream with 422.
  const [periodKey, setPeriodKey] = useState<string>("");
  const [grid, setGrid] = useState<Grid | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CleaningError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!periodKey) return;
    // Cancellation flag: an aborted/stale request must NOT touch state, or its
    // .finally would flip `loading` off for the request that's still in flight
    // (which briefly showed "No report data").
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    cleaningService
      .getReportData(periodType, periodKey, controller.signal)
      .then((g) => {
        if (!cancelled) setGrid(g);
      })
      .catch((err) => {
        if (!cancelled && err instanceof CleaningError) setError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [periodType, periodKey, reloadKey]);

  const retry = () => setReloadKey((k) => k + 1);

  return (
    <div className="flex flex-col gap-4">
      <PeriodPicker
        periodType={periodType}
        periodKey={periodKey}
        onChange={(type, key) => {
          setPeriodType(type);
          setPeriodKey(key);
        }}
        disabled={loading}
      />

      {error && !grid ? (
        <CleaningErrorState error={error} onRetry={retry} />
      ) : !grid || loading ? (
        // No grid yet → still loading; keep showing the skeleton (never a flash of empty).
        <ReportsSkeleton />
      ) : (
        <ReportsView grid={grid} periodType={periodType} periodKey={periodKey} />
      )}
    </div>
  );
}
