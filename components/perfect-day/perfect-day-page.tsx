"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useCanAccessRoute } from "@/lib/auth/use-auth";
import { useApprovals } from "@/lib/hooks/use-approvals";
import { useEffectiveStoreCode } from "@/lib/hooks/use-cleaning";
import { useStoreTasks } from "@/lib/hooks/use-store-tasks";
import { isIsoDate, todayIso } from "@/lib/perfect-day/dates";
import { ACTION_ICON } from "@/lib/perfect-day/icons";
import { usePerfectDayPanelStore } from "@/lib/store/perfect-day-panel.store";
import type { TaskInstance } from "@/types/perfect-day.types";
import { ActivityTab } from "./activity-tab";
import { ApprovalsTab, useApprovalStores } from "./approvals-tab";
import { DayNav } from "./day-nav";
import { HistoryTab } from "./history-tab";
import { LeaveTaskButton, LeaveTaskDialog, useAfterLeaveWrite } from "./leave-task";
import { SomethingHappenedDialog } from "./something-happened/something-happened";
import { TaskBoard } from "./task-board";

const ReportIcon = ACTION_ICON.report;
/** The day and the two buttons need a row of their own until `xl`; on a phone they wrap. */
const HEADER_LAYOUT = "md:flex-col md:items-start xl:flex-row xl:items-center [&>div:last-child]:flex-wrap";

/** The "Something happened" dialog: closed, or open (on one report's card when "Report again" asked). */
interface ReportDialogState {
  open: boolean;
  focusTemplateId: number | null;
}

const TABS = ["tasks", "activity", "approve", "history"] as const;
type PageTab = (typeof TABS)[number];
const isTab = (value: string | null): value is PageTab => value !== null && (TABS as readonly string[]).includes(value);

function PageSkeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

/**
 * Perfect Day: the selected store's tasks for a day (the same list and details
 * as the Screens panel), what happened that day (Activity), the reports waiting
 * for the caller's OK across their stores (To approve, only for people who may
 * approve), and a History tab.
 * `?store=` (a notification's link), `?task=`, `?date=` and `?tab=` live in the URL.
 */
export function PerfectDayPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PerfectDayScreen />
    </Suspense>
  );
}

function PerfectDayScreen() {
  const t = useTranslations("perfectDay");
  const tReport = useTranslations("perfectDay.reportIt");
  const dir = useLocale() === "ar" ? "rtl" : "ltr";
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const selectedStoreCode = useEffectiveStoreCode();
  const store = params.get("store") || selectedStoreCode;
  const rawDate = params.get("date");
  const date = isIsoDate(rawDate) ? rawDate : undefined;

  // To approve shows only to people the approvals rule lets in at one store at least.
  const approvalStores = useApprovalStores();
  const canApprove = approvalStores.length > 0;
  const approvals = useApprovals(approvalStores);
  // An approver without data entry at the store (Schedule Specialist, Upper MGMT) sees To approve alone.
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const numericStoreId = overviewStores?.find((o) => o.storeId === store)?.id;
  const canReadTasks = useCanAccessRoute({ service: "Data", method: "GET", path: `/engine/stores/${store || "store"}/tasks`, storeId: numericStoreId });
  const approveOnly = canApprove && !canReadTasks;
  const rawTab = params.get("tab");
  const requested: PageTab = isTab(rawTab) ? rawTab : "tasks";
  const tabChecks: Array<[PageTab, boolean]> = [
    ["approve", approveOnly],
    ["tasks", requested === "approve" && !canApprove],
  ];
  const tab: PageTab = tabChecks.find(([, applies]) => applies)?.[0] ?? requested;

  // `?task=` is the single source of the open task, so a notification link
  // opened while this page is already showing still lands on its task.
  const rawTask = Number(params.get("task"));
  // A cleaning row's id is its AuditApp task id made negative (lib/perfect-day/cleaning.ts).
  const selectedId = Number.isInteger(rawTask) && rawTask !== 0 ? rawTask : null;

  // The dashboard-wide due alert stays quiet while a ringing task is open here.
  const viewingId = tab === "tasks" ? selectedId : null;
  useEffect(() => {
    const { setViewingTaskId } = usePerfectDayPanelStore.getState();
    setViewingTaskId(viewingId);
    return () => setViewingTaskId(null);
  }, [viewingId]);

  const tasks = useStoreTasks(approveOnly ? null : store, date);

  const setParam = useCallback(
    (change: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      Object.entries(change).forEach(([key, value]) => (value === null ? next.delete(key) : next.set(key, value)));
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const [reportDialog, setReportDialog] = useState<ReportDialogState>({ open: false, focusTemplateId: null });
  const openReport = useCallback((task?: TaskInstance) => setReportDialog({ open: true, focusTemplateId: task?.template.id ?? null }), []);
  const [leaving, setLeaving] = useState(false);
  const afterLeaveWrite = useAfterLeaveWrite(tasks.refetch);

  const openFromActivity = useCallback((id: number) => setParam({ tab: null, task: String(id) }), [setParam]);

  const selectApproval = useCallback((id: number | null) => setParam({ task: id === null ? null : String(id) }), [setParam]);

  if (!store && !canApprove) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("title")} description={t("description")} />
        <p className="rounded-lg border border-dashed py-16 text-center text-sm text-muted-foreground">{t("noStore")}</p>
      </div>
    );
  }

  const shownDate = date ?? tasks.date ?? todayIso();
  const noStore = <p className="rounded-lg border border-dashed py-16 text-center text-sm text-muted-foreground">{t("noStore")}</p>;

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("description")} className={HEADER_LAYOUT}>
        {(tab === "tasks" || tab === "activity") && store && (
          <>
            <DayNav value={shownDate} followsToday={!date} onChange={(v) => setParam({ date: v, task: null })} />
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" disabled={tasks.reportIt.length === 0} onClick={() => openReport()}>
              <ReportIcon className="size-3.5" aria-hidden="true" />
              {tReport("button")}
            </Button>
            <LeaveTaskButton placement="page" onClick={() => setLeaving(true)} />
          </>
        )}
      </PageHeader>

      <Tabs value={tab} onValueChange={(v) => setParam({ tab: v === "tasks" ? null : v, task: null })} dir={dir} className="w-full">
        <TabsList className="h-auto w-max flex-nowrap gap-1 p-1">
          {!approveOnly && (
            <>
              <TabsTrigger value="tasks" className="whitespace-nowrap">
                {t("tabs.tasks")}
              </TabsTrigger>
              <TabsTrigger value="activity" className="whitespace-nowrap">
                {t("tabs.activity")}
              </TabsTrigger>
            </>
          )}
          {canApprove && (
            <TabsTrigger value="approve" className="whitespace-nowrap">
              {approvals.items.length > 0 ? t("tabs.approveCount", { count: approvals.items.length }) : t("tabs.approve")}
            </TabsTrigger>
          )}
          {!approveOnly && (
            <TabsTrigger value="history" className="whitespace-nowrap">
              {t("tabs.history")}
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="tasks" className="mt-4">
          {store ? (
            <TaskBoard
              tasks={tasks}
              approvals={approvals}
              layout="split"
              selectedId={selectedId}
              onSelect={(id) => setParam({ task: id === null ? null : String(id) })}
            />
          ) : (
            noStore
          )}
        </TabsContent>
        <TabsContent value="activity" className="mt-4">
          {store ? <ActivityTab tasks={tasks} onOpenTask={openFromActivity} onReportAgain={openReport} /> : noStore}
        </TabsContent>
        {canApprove && (
          <TabsContent value="approve" className="mt-4">
            <ApprovalsTab approvals={approvals} selectedId={selectedId} onSelect={selectApproval} />
          </TabsContent>
        )}
        <TabsContent value="history" className="mt-4">
          {store ? <HistoryTab store={store} /> : noStore}
        </TabsContent>
      </Tabs>
      {store && (
        <SomethingHappenedDialog
          open={reportDialog.open}
          onOpenChange={(open) => setReportDialog((current) => ({ ...current, open }))}
          tasks={tasks.tasks}
          reportIt={tasks.reportIt}
          storeId={store}
          focusTemplateId={reportDialog.focusTemplateId}
          report={tasks.report}
          cancel={tasks.cancel}
          onCreated={(task) => setParam({ task: String(task.id) })}
        />
      )}
      {store && <LeaveTaskDialog open={leaving} onOpenChange={setLeaving} store={store} onChanged={afterLeaveWrite} />}
    </div>
  );
}
