"use client";

import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { UserX } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { PerfectDayError, perfectDayService } from "@/lib/api/services/perfect-day.service";
import { schedulingService } from "@/lib/api/services/scheduling.service";
import { useTaskDetailLoad } from "@/lib/hooks/use-task-history";
import { GROUP_ROW_LIMIT } from "@/lib/perfect-day/constants";
import { todayIso } from "@/lib/perfect-day/dates";
import { CATEGORY_ICON } from "@/lib/perfect-day/icons";
import { timeMs } from "@/lib/perfect-day/status";
import { formatMinutes } from "@/lib/scheduling/utils";
import { formatDateOnly, formatTimestamp } from "@/lib/utils/date-display";
import type { TaskInstance } from "@/types/perfect-day.types";
import type { EmployeeAbsence } from "@/types/scheduling.types";
import { OverflowText } from "./overflow-text";
import { StatusIcon } from "./status-badge";
import { TaskDetail } from "./task-detail";
import { AreaTile } from "./area-tile";
import { taskName } from "@/lib/perfect-day/task-name";

/** The range endpoint wants a first day: before anything was ever filed. */
const HISTORY_FROM = "2015-01-01";
/** Rows shown before "Show all": a profile tab is a short read, the rest is one click away. */
const ROW_GROUPS = 3;
const ROW_LIMIT = GROUP_ROW_LIMIT * ROW_GROUPS;
const NO_TASK = () => undefined;

const isCanceled = (err: unknown): boolean => axios.isCancel(err) || (err instanceof Error && err.name === "CanceledError");

/** One line of the tab: a task about the employee, or an absence recorded for them. */
type Entry =
  | { kind: "task"; key: string; day: string; when: number; id: number; task: TaskInstance }
  | { kind: "absence"; key: string; day: string; when: number; id: number; store: string; absence: EmployeeAbsence };

const taskEntry = (task: TaskInstance): Entry => ({
  kind: "task",
  key: `task:${task.store_id}:${task.id}`,
  day: task.business_date,
  when: timeMs(task.completed_at ?? task.due_at) ?? 0,
  id: task.id,
  task,
});

const absenceEntry = (store: string, absence: EmployeeAbsence): Entry => ({
  kind: "absence",
  key: `absence:${store}:${absence.actual_shift_id}`,
  day: absence.shift_date,
  when: timeMs(absence.starts_at_utc) ?? 0,
  id: Number(absence.actual_shift_id) || 0,
  store,
  absence,
});

/** Newest first: the day, then when it was finished (or due, or started), then the id. */
const newestFirst = (a: Entry, b: Entry): number => {
  if (a.day !== b.day) return a.day < b.day ? 1 : -1;
  return b.when - a.when || b.id - a.id;
};

const asPerfectDayError = (reason: unknown): PerfectDayError =>
  reason instanceof PerfectDayError ? reason : new PerfectDayError("Failed to load notes and reports.", "UNKNOWN");

interface Loaded {
  key: string;
  entries: Entry[];
  error: PerfectDayError | null;
}

/**
 * Every task whose subject is this employee, across the stores asked for
 * (`GET stores/{store}/tasks/range?subject_employee_id=`), merged with the
 * employee's OperationsPizza absences at those stores. A store the viewer
 * may not read is left out; only when every task store fails is it an error.
 * Absences are an extra: a store that refuses them (403, 404) or fails is
 * skipped quietly.
 */
function useEmployeeTasks(stores: readonly string[], employeeId: number) {
  const storeKey = [...new Set(stores)].sort().join("|");
  const [revision, setRevision] = useState(0);
  const key = `${storeKey}|${employeeId}|${revision}`;
  const [result, setResult] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!storeKey) return undefined;
    const controller = new AbortController();
    const load = async () => {
      const to = todayIso();
      const storeList = storeKey.split("|");
      const [answers, absenceAnswers] = await Promise.all([
        Promise.allSettled(storeList.map((store) => perfectDayService.getRange(store, { from: HISTORY_FROM, to, subject_employee_id: employeeId }, controller.signal))),
        Promise.allSettled(storeList.map((store) => schedulingService.getEmployeeAbsences(store, String(employeeId), undefined, controller.signal))),
      ]);
      if (controller.signal.aborted || answers.some((a) => a.status === "rejected" && isCanceled(a.reason))) return;
      const ok = answers.flatMap((a) => (a.status === "fulfilled" ? a.value.tasks : []));
      const absences = absenceAnswers.flatMap((a, i) => (a.status === "fulfilled" ? a.value.map((absence) => absenceEntry(storeList[i], absence)) : []));
      const failed = answers.every((a) => a.status === "rejected");
      const reason = answers.find((a): a is PromiseRejectedResult => a.status === "rejected")?.reason;
      const error = failed ? asPerfectDayError(reason) : null;
      setResult({ key, entries: [...ok.map(taskEntry), ...absences].sort(newestFirst), error });
    };
    void load();
    return () => controller.abort();
  }, [storeKey, employeeId, key]);

  const reload = () => setRevision((n) => n + 1);
  const loading = storeKey !== "" && result?.key !== key;
  return { entries: result?.entries ?? [], loading, error: result?.key === key ? result.error : null, reload };
}

function TaskBody({ task }: { task: TaskInstance }) {
  const t = useTranslations("perfectDay.history");
  const { task: full, error } = useTaskDetailLoad(task.store_id, task.id);
  const [nowMs] = useState(() => Date.now());
  return (
    <div className="px-4 pb-4">
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error.message}
        </p>
      )}
      {!error && !full && <Skeleton className="h-16 w-full" aria-label={t("loadingTask")} />}
      {full && <TaskDetail task={full} status={full.status} nowMs={nowMs} readOnly compact onOpenTask={NO_TASK} />}
    </div>
  );
}

function Row({ task, withStore, onOpen }: { task: TaskInstance; withStore: boolean; onOpen: () => void }) {
  const tStatus = useTranslations("perfectDay.status");
  const Category = CATEGORY_ICON[task.template.category];
  const name = task.report_type ? `${task.template.name} · ${task.report_type.label}` : taskName(task);
  const note = task.note?.trim() || task.skip_reason || "";
  const date = formatDateOnly(task.business_date);
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start hover:bg-muted/60">
        <AreaTile area={task.template.category} icon={Category} />
        <span className="min-w-0 flex-1">
          <OverflowText className="block truncate text-xs font-medium" fullText={name}>
            {name}
          </OverflowText>
          {note && (
            <OverflowText className="block truncate text-[11px] text-muted-foreground" fullText={note}>
              {note}
            </OverflowText>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground">
          <StatusIcon status={task.status} className="size-3.5" />
          <span className="hidden sm:inline">{tStatus(task.status)}</span>
          <span>{withStore ? `${date} · ${task.store_id}` : date}</span>
        </span>
      </button>
    </li>
  );
}

/** Text of a key that may not be in the locale files yet: the English fallback keeps the row readable. */
type AbsenceT = ReturnType<typeof useTranslations>;
const textOr = (t: AbsenceT, key: string, fallback: string, values?: Record<string, string>): string => (t.has(key) ? t(key, values) : fallback);

function AbsenceRow({ absence, store, withStore }: { absence: EmployeeAbsence; store: string; withStore: boolean }) {
  const t = useTranslations("perfectDay.employeeTasks");
  const reason = absence.absence_reason?.name ?? textOr(t, "absenceNotRecorded", "Not recorded");
  const name = `${t("absence")} · ${reason}`;
  const date = formatDateOnly(absence.shift_date);
  const time = `${formatTimestamp(absence.starts_at_utc, "h:mm a")} – ${formatTimestamp(absence.ends_at_utc, "h:mm a")}`;
  const detail = [
    absence.notice_minutes != null ? textOr(t, "absenceNotice", `called off ${formatMinutes(absence.notice_minutes)} ahead`, { notice: formatMinutes(absence.notice_minutes) }) : "",
    absence.note?.trim() ?? "",
    absence.imported_debrief_id != null ? textOr(t, "absenceImported", "imported") : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li>
      <div className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5">
        <UserX aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <OverflowText className="block truncate text-xs font-medium" fullText={t("absenceRow", { reason: name, date })}>
            {name}
          </OverflowText>
          {detail && (
            <OverflowText className="block truncate text-[11px] text-muted-foreground" fullText={detail}>
              {detail}
            </OverflowText>
          )}
        </span>
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{withStore ? `${date} · ${time} · ${store}` : `${date} · ${time}`}</span>
      </div>
    </li>
  );
}

interface EmployeeTasksTabProps {
  employeeId: number;
  employeeName: string;
  /** Store NUMBERS the employee works at (the profile's own store first). */
  stores: readonly string[];
}

/**
 * The profile's "Notes & reports": every task about this employee and every
 * absence recorded for them across their stores, newest first, read only. A task
 * row opens the task with its steps and proofs; an absence row is read only.
 */
export function EmployeeTasksTab({ employeeId, employeeName, stores }: EmployeeTasksTabProps) {
  const t = useTranslations("perfectDay");
  const { entries, loading, error, reload } = useEmployeeTasks(stores, employeeId);
  const [showAll, setShowAll] = useState(false);
  const [openTask, setOpenTask] = useState<TaskInstance | null>(null);
  const withStore = useMemo(() => new Set(entries.map((entry) => (entry.kind === "task" ? entry.task.store_id : entry.store))).size > 1, [entries]);
  const visible = showAll ? entries : entries.slice(0, ROW_LIMIT);

  if (loading && entries.length === 0) {
    return (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-2">
        <p role="alert" className="text-xs text-destructive">
          {t("employeeTasks.error")}
        </p>
        <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={reload}>
          {t("employeeTasks.retry")}
        </Button>
      </div>
    );
  }

  if (entries.length === 0) {
    return <p className="py-10 text-center text-xs text-muted-foreground">{t("employeeTasks.empty", { name: employeeName })}</p>;
  }

  return (
    <div className="max-w-3xl space-y-1">
      <ul className="space-y-0.5">
        {visible.map((entry) =>
          entry.kind === "task" ? (
            <Row key={entry.key} task={entry.task} withStore={withStore} onOpen={() => setOpenTask(entry.task)} />
          ) : (
            <AbsenceRow key={entry.key} absence={entry.absence} store={entry.store} withStore={withStore} />
          ),
        )}
      </ul>
      {entries.length > ROW_LIMIT && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="px-1 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
          {showAll ? t("showLess") : t("showAll", { count: entries.length })}
        </button>
      )}

      <Sheet open={openTask !== null} onOpenChange={(open) => !open && setOpenTask(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{openTask ? taskName(openTask) : t("employeeTasks.title")}</SheetTitle>
            <SheetDescription className="sr-only">{employeeName}</SheetDescription>
          </SheetHeader>
          {openTask && <TaskBody key={openTask.id} task={openTask} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}
