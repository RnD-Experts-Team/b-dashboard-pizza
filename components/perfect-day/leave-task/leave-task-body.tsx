"use client";

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { perfectDayService } from "@/lib/api/services/perfect-day.service";
import { useLocaleDir } from "@/lib/hooks/use-locale-dir";
import { usePerfectDayPanelStore } from "@/lib/store/perfect-day-panel.store";
import type { TaskInstance } from "@/types/perfect-day.types";
import { TOUCH_TARGET, type LeaveTab } from "./constants";
import type { StoreClock } from "./form-state";
import { LeaveTaskForm } from "./leave-task-form";
import { LeftTasksList } from "./left-tasks-list";
import { failureOf } from "./server-errors";
import { safeZone } from "./store-time";
import { useHandovers } from "./use-handovers";

/** What the dialog and the panel view share: the store, and what to do after a write. */
export interface LeaveTaskBodyProps {
  /** Store NUMBER. */
  store: string;
  /** Runs after every write that went through (refetch the day's tasks). */
  onChanged: () => void;
}

/**
 * After a write: the day's list is refetched and the pages that watch the panel's `revision` reload
 * quietly, the same as every other write made from the panel.
 */
export function useAfterLeaveWrite(refetch: () => Promise<void>): () => void {
  return useCallback(() => {
    usePerfectDayPanelStore.getState().bumpRevision();
    void refetch();
  }, [refetch]);
}

function LoadingBody() {
  return (
    <div aria-busy="true" className="space-y-3">
      <Skeleton className="h-10 w-full rounded-lg" />
      <Skeleton className="h-10 w-full rounded-lg" />
      <Skeleton className="h-24 w-full rounded-lg" />
    </div>
  );
}

/** The form and the list of "Leave a task", one component for both shells. */
export function LeaveTaskBody({ store, onChanged }: LeaveTaskBodyProps) {
  const t = useTranslations("perfectDay.leaveTask");
  const dir = useLocaleDir();
  const { data, error, loading, reload, retry } = useHandovers(store);
  const [tab, setTab] = useState<LeaveTab>("leave");
  const [editing, setEditing] = useState<TaskInstance | null>(null);
  // Counts the tasks left, so the next new form starts empty.
  const [formRun, setFormRun] = useState(0);
  const times = data?.store ?? null;
  const clock = useMemo<StoreClock>(() => ({ times, zone: safeZone(times?.timezone) }), [times]);

  const saved = (_task: TaskInstance, mode: "created" | "updated") => {
    toast.success(t(mode === "created" ? "toast.left" : "toast.updated"));
    setEditing(null);
    setFormRun((run) => run + 1);
    setTab("mine");
    void reload();
    onChanged();
  };

  const withdraw = async (task: TaskInstance) => {
    try {
      await perfectDayService.withdrawHandover(store, task.id);
    } catch (err) {
      toast.error(failureOf(err).message || t("toast.failed"));
      throw err;
    }
    toast.success(t("toast.withdrawn"));
    void reload();
    onChanged();
  };

  const edit = (task: TaskInstance) => {
    setEditing(task);
    setTab("leave");
  };

  if (loading && !data) return <LoadingBody />;
  if (!data) {
    return (
      <div className="space-y-2 rounded-xl border border-dashed border-border px-4 py-8 text-center">
        <p role="alert" className="text-sm text-destructive">
          {error?.message || t("loadFailed")}
        </p>
        <Button type="button" variant="outline" className={TOUCH_TARGET} onClick={() => void retry()}>
          {t("retry")}
        </Button>
      </div>
    );
  }

  return (
    <Tabs value={tab} onValueChange={(next) => setTab(next as LeaveTab)} dir={dir} className="@container/leave gap-4">
      <TabsList className="grid h-10 w-full grid-cols-2">
        <TabsTrigger value="leave">{t("tabs.leave")}</TabsTrigger>
        <TabsTrigger value="mine">{t("tabs.mine", { count: data.handovers.length })}</TabsTrigger>
      </TabsList>
      <TabsContent value="leave">
        <LeaveTaskForm
          key={`${editing?.id ?? "new"}-${formRun}`}
          store={store}
          clock={clock}
          managers={data.managers}
          editing={editing}
          onSaved={saved}
          onCancelEdit={() => setEditing(null)}
        />
      </TabsContent>
      <TabsContent value="mine" className="@xl/leave:min-h-98">
        <LeftTasksList tasks={data.handovers} zone={clock.zone} onEdit={edit} onWithdraw={withdraw} />
      </TabsContent>
    </Tabs>
  );
}
