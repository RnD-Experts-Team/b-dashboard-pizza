"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImageDown,
  Info,
  Loader2,
  RefreshCw,
  Save,
  Store as StoreIcon,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { CleaningError } from "@/lib/api/services/cleaning.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import { canWriteCleaningAssignments } from "@/lib/auth/cleaning-access";
import { useCleaningAssignments } from "@/lib/hooks/use-cleaning-assignments";
import { todayIso } from "@/lib/hooks/use-cleaning";
import {
  ASSIGNMENT_FREQUENCY_FILTERS,
  addDays,
  assignmentsCsvFileName,
  buildAssignmentsCsv,
  countByFrequency,
  filterTasks,
  suggestedTasks,
  suggestionSources,
  unassignedCount,
  type AssignmentFrequencyFilter,
} from "@/lib/cleaning/assignments";
import { assignmentsImageFileName, buildAssignmentsImage } from "@/lib/cleaning/assignments-image";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { AssignGrid } from "./assign-grid";
import { CleaningErrorState } from "./cleaning-error";
import { StorePicker, type StoreOption } from "./store-picker";

/** What the manager asked to change while edits are still unsaved. */
type PendingChange = { store?: StoreOption; date?: string; reload?: true };

/**
 * Assign tab — the store manager plans who does which task for a day.
 * Advisory: it pre-selects "who did it" in the Complete form and shows on the
 * Due row, and never blocks a button (guide 2.1).
 */
export function AssignTab() {
  const t = useTranslations("cleaningChart");
  const ta = useTranslations("cleaningChart.assign");
  const tFreq = useTranslations("cleaningChart.frequency");
  const { overviewStores, canAccessRoute, hasAnyRole } = useAuthStore();
  const { selectedStore } = useSelectedStoreStore();

  const options: StoreOption[] = useMemo(
    () =>
      (overviewStores ?? []).map((s) => ({
        id: Number(s.id),
        code: s.storeId ?? s.id,
        name: s.name,
      })),
    [overviewStores]
  );

  const [store, setStore] = useState<StoreOption | null>(null);
  // Managers plan the NEXT day — that is what the tab opens on.
  const [date, setDate] = useState<string>(() => addDays(todayIso(), 1));
  const [filter, setFilter] = useState<AssignmentFrequencyFilter>("all");
  const [clearOpen, setClearOpen] = useState(false);
  const [pending, setPending] = useState<PendingChange | null>(null);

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

  const { grid, draft, loading, error, saving, dirty, saveable, toggle, clear, save, reload } =
    useCleaningAssignments(store?.id ?? null, date);

  // Seeing a store's plan and CHANGING it are two rules (GET vs POST): someone who
  // may only read gets a plain grid with Save / Clear all off, not a 403 at the end.
  const canWrite = store ? canWriteCleaningAssignments({ canAccessRoute, hasAnyRole }, String(store.id)) : false;

  // A reload would drop unsaved ticks without a word — say so first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const apply = (change: PendingChange) => {
    if (change.store) setStore(change.store);
    if (change.date) setDate(change.date);
    if (change.reload) void reload();
  };
  /** Any move that would drop the draft goes through here. */
  const request = (change: PendingChange) => {
    if (dirty) setPending(change);
    else apply(change);
  };

  const visibleTasks = useMemo(
    () => (grid ? filterTasks(grid.tasks, filter) : []),
    [grid, filter]
  );
  const counts = useMemo(() => countByFrequency(grid?.tasks ?? []), [grid]);
  const suggested = useMemo(() => (grid ? suggestedTasks(grid) : []), [grid]);
  const sources = useMemo(() => (grid ? suggestionSources(grid) : []), [grid]);
  const missingPeople = grid ? unassignedCount(grid.tasks, draft) : 0;
  const clearable = visibleTasks.filter((task) => (draft[task.taskId] ?? task.employeeIds).length > 0);

  const handleSave = async () => {
    try {
      await save();
      toast.success(ta("toasts.saved"));
    } catch (err) {
      toast.error(
        err instanceof CleaningError
          ? err.code === "FORBIDDEN"
            ? ta("noStoreAccess")
            : err.message
          : ta("toasts.saveFailed")
      );
    }
  };

  const handleExport = () => {
    if (!grid) return;
    const blob = new Blob([buildAssignmentsCsv(grid, draft)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = assignmentsCsvFileName(grid.date);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(ta("toasts.exported"));
  };

  // A clean picture of the WHOLE plan (every task, the draft as it stands) —
  // for printing or posting in the store's chat. Drawn on a canvas, so it does
  // not depend on theme, scroll position or the active filter.
  const [imaging, setImaging] = useState(false);
  const handleExportImage = async () => {
    if (!grid || imaging) return;
    setImaging(true);
    try {
      const blob = await buildAssignmentsImage(grid, draft, {
        title: ta("imageTitle", { date: grid.date }),
        subtitle: store ? `${store.name} · ${store.code}` : "",
        taskColumn: ta("columns.task"),
        frequency: {
          daily: tFreq("daily"),
          hourly: tFreq("hourly"),
          weekly: tFreq("weekly"),
          monthly: tFreq("monthly"),
        },
        groupCount: (count) => ta("groupCount", { count }),
        totalRow: ta("imageTotalRow"),
        suggested: ta("suggested"),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = assignmentsImageFileName(grid.date);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(ta("toasts.exportedImage"));
    } catch {
      toast.error(ta("toasts.exportImageFailed"));
    } finally {
      setImaging(false);
    }
  };

  const tomorrow = addDays(todayIso(), 1);

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar — store, day navigation, then the actions at the end */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StorePicker
            options={options}
            value={store?.id ?? null}
            onChange={(s) => s.id !== store?.id && request({ store: s })}
            loading={options.length === 0}
          />
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              onClick={() => request({ date: addDays(date, -1) })}
              aria-label={ta("previousDay")}
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </Button>
            <DatePicker
              value={date}
              onChange={(d) => d && d !== date && request({ date: d })}
              className="w-full sm:w-40"
            />
            <Button
              variant="outline"
              size="icon"
              onClick={() => request({ date: addDays(date, 1) })}
              aria-label={ta("nextDay")}
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </Button>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={date === tomorrow}
            onClick={() => request({ date: tomorrow })}
          >
            {ta("tomorrow")}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={() => request({ reload: true })}
            disabled={loading || !store}
            aria-label={ta("refresh")}
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-foreground" aria-hidden="true" />
              {ta("unsaved")}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={handleExport} disabled={!grid || grid.tasks.length === 0}>
            <Download className="me-1.5 h-4 w-4" />
            {ta("exportCsv")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportImage}
            disabled={!grid || grid.tasks.length === 0 || imaging}
          >
            {imaging ? (
              <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
            ) : (
              <ImageDown className="me-1.5 h-4 w-4" />
            )}
            {ta("exportImage")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setClearOpen(true)}
            disabled={!canWrite || clearable.length === 0 || saving}
          >
            <Trash2 className="me-1.5 h-4 w-4" />
            {ta("clearAll")}
          </Button>
          <Button size="sm" onClick={handleSave} disabled={!canWrite || !saveable || saving}>
            {saving ? (
              <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Save className="me-1.5 h-4 w-4" />
            )}
            {saving ? ta("saving") : ta("save")}
          </Button>
        </div>
      </div>

      {!store ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
          <StoreIcon className="h-8 w-8 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("page.noStoreTitle")}</p>
            <p className="max-w-sm text-xs text-muted-foreground">{t("page.noStoreDescription")}</p>
          </div>
        </div>
      ) : (
        <>
          {loading && !grid && <AssignSkeleton />}
          {error && !grid && (
            <CleaningErrorState
              // A 403 here almost always means the store on screen isn't one this
              // user manages (backend guide 2026-12-14 §5) — say that, not "error".
              error={error.code === "FORBIDDEN" ? new CleaningError(ta("noStoreAccess"), "FORBIDDEN") : error}
              onRetry={() => void reload()}
            />
          )}
          {grid && !canWrite && (
            <p className="rounded-lg border border-dashed px-3 py-1.5 text-xs text-muted-foreground">
              {ta("readOnly")}
            </p>
          )}
          {grid && (
            <>
              {/* Frequency filter, with counts (same look as the Due status filter) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex w-full gap-1 rounded-lg border bg-muted/40 p-1 sm:w-auto">
                  {/* Only the frequencies this store actually has (plus All and
                      the one selected) — a "Monthly 0" is just noise. */}
                  {ASSIGNMENT_FREQUENCY_FILTERS.filter(
                    (key) => key === "all" || key === filter || counts[key] > 0
                  ).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={cn(
                        "inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium transition-colors sm:flex-none sm:px-3",
                        filter === key
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span className="truncate">{ta(`filters.${key}`)}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-1.5 text-xs tabular-nums",
                          filter === key ? "bg-muted" : "bg-muted/60"
                        )}
                      >
                        {counts[key]}
                      </span>
                    </button>
                  ))}
                </div>
                {missingPeople > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {ta("unassignedCount", { count: missingPeople })}
                  </span>
                )}
              </div>

              {suggested.length > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-dashed px-3 py-1.5 text-xs text-muted-foreground"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{ta("banner", { count: suggested.length, from: sources.join(", ") })}</p>
                </div>
              )}

              {grid.tasks.length === 0 ? (
                <Empty text={ta("empty", { date: grid.date })} />
              ) : grid.employees.length === 0 ? (
                <Empty text={ta("noEmployees")} />
              ) : visibleTasks.length === 0 ? (
                <Empty text={ta("emptyFiltered")} />
              ) : (
                <AssignGrid
                  tasks={visibleTasks}
                  allTasks={grid.tasks}
                  employees={grid.employees}
                  draft={draft}
                  onToggle={toggle}
                  disabled={saving || !canWrite}
                />
              )}
              <p className="text-xs text-muted-foreground">{ta("advisory")}</p>
            </>
          )}
        </>
      )}

      {/* Clear all — only the tasks the filter is showing, nothing stored until Save */}
      <AlertDialog open={clearOpen} onOpenChange={setClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ta("clearDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {ta("clearDialog.description", { count: clearable.length })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                clear(clearable.map((task) => task.taskId));
                setClearOpen(false);
              }}
            >
              {ta("clearDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Leaving with unsaved ticks */}
      <AlertDialog open={pending != null} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ta("discardDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {ta("discardDialog.description", { date })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{ta("discardDialog.keep")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pending) apply(pending);
                setPending(null);
              }}
            >
              {ta("discardDialog.discard")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center rounded-lg border border-dashed py-16 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}

function AssignSkeleton() {
  return (
    <div className="space-y-2 rounded-lg border p-3" aria-hidden="true">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </div>
  );
}
