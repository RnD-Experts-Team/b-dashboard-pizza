"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { useScreenTasksUiStore } from "@/components/screen-project/tasks/tasks-ui.store";
import { useAuthStore } from "@/lib/auth/auth.store";
import type { StoreTasks } from "@/lib/hooks/use-store-tasks";
import { SNOOZE_MINUTES } from "@/lib/perfect-day/constants";
import { displayStatus } from "@/lib/perfect-day/status";
import { usePerfectDayPanelStore } from "@/lib/store/perfect-day-panel.store";
import { AlertToast, LateEdge } from "./alert-toast";
import { useRingingTasks, useTaskAlerts } from "./use-task-alerts";

const PERFECT_DAY_ROUTE = "/dashboard/perfect-day";

/** The Your Perfect Day page itself (any locale), not its sub-pages: it lists the late task first already. */
function isTaskPage(pathname: string): boolean {
  return pathname.endsWith(PERFECT_DAY_ROUTE);
}
/** Above the page and its sticky headers, below dialogs and sheets (z-50): an open dialog dims the toast instead of being covered by it. */
const Z_TOAST = 45;
/** Gap between the topbar's bottom edge and the toast. */
const TOAST_GAP_PX = 8;

/**
 * The topbar's bottom edge (px from the top of the window), so the toast sits
 * right under it in every shell layout instead of covering the breadcrumb;
 * 0 while there is no topbar on the page.
 */
function useTopbarBottom(): number {
  const [bottom, setBottom] = useState(0);
  useEffect(() => {
    const header = document.querySelector("header");
    if (!header) return undefined;
    const measure = () => setBottom(Math.max(0, Math.round(header.getBoundingClientRect().bottom)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return bottom;
}

interface DashboardTaskAlertProps {
  /** The floating button's list: the same entry and poll, never a second timer. */
  tasks: StoreTasks;
  /** Store NUMBER the list is for; null keeps the alert idle. */
  storeNumber: string | null;
  /** The floating panel is open on its Tasks tab: the person is already on the list. */
  quiet: boolean;
}

/**
 * The due / late alert on every dashboard page: the Screens toast, beeps,
 * title flash and (once late) the edge, for the store the floating Perfect Day
 * button follows. Quiet while the Screens view is mounted (its own alert owns
 * it there), while the floating panel shows the tasks, and while one of the
 * ringing tasks is open on the Perfect Day page. "Do it" opens the
 * task in the floating panel, or on the Perfect Day pages (where the button is
 * hidden) in the page itself; Snooze snoozes the lead task like the Screens toast.
 * On the Your Perfect Day page itself the toast is left out (it would cover the
 * page's heading, and the page lists the late task first): the beeps, title flash and edge stay.
 * A super admin never gets the alert; the button, its badge and the list stay.
 */
export function DashboardTaskAlert({ tasks, storeNumber, quiet }: DashboardTaskAlertProps) {
  const t = useTranslations("perfectDay");
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const screensMounted = useScreenTasksUiStore((s) => s.screensMounted);
  const topbarBottom = useTopbarBottom();
  const ringing = useRingingTasks(tasks.tasks, tasks.nowMs);
  const viewingTaskId = usePerfectDayPanelStore((s) => s.viewingTaskId);
  const onIt = ringing.some((task) => task.id === viewingTaskId);
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin());
  const active = !isSuperAdmin && storeNumber !== null && !quiet && !onIt && !screensMounted && ringing.length > 0;
  useTaskAlerts(ringing, active, tasks.nowMs);

  const lead = ringing[0] ?? null;
  if (!active || lead === null || storeNumber === null) return null;

  const leadLate = displayStatus(lead, tasks.nowMs) === "late";
  const late = ringing.some((task) => displayStatus(task, tasks.nowMs) === "late");

  const doIt = () => {
    if (!pathname.includes(PERFECT_DAY_ROUTE)) {
      usePerfectDayPanelStore.getState().open("tasks", { storeId: storeNumber, taskId: lead.id });
      return;
    }
    const query = new URLSearchParams({ store: storeNumber, task: String(lead.id) });
    router.push(`/${locale}${PERFECT_DAY_ROUTE}?${query.toString()}`, { scroll: false });
  };

  const snooze = async () => {
    try {
      await tasks.snooze(lead, SNOOZE_MINUTES);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("alert.snoozeFailed"));
    }
  };

  const showToast = !isTaskPage(pathname);

  return (
    <>
      {showToast && (
        <div className="pointer-events-none fixed inset-x-0 flex justify-center px-3" style={{ zIndex: Z_TOAST, top: topbarBottom + TOAST_GAP_PX }}>
          <AlertToast lead={lead} late={leadLate} extra={ringing.length - 1} surface="page" onDoIt={doIt} onSnooze={() => void snooze()} />
        </div>
      )}
      {late && <LateEdge surface="page" />}
    </>
  );
}
