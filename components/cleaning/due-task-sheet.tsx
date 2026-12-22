"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Info, Loader2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cleaningService, CleaningError } from "@/lib/api/services/cleaning.service";
import type { StoreTask } from "@/types/cleaning.types";
import { CleaningErrorState } from "./cleaning-error";
import { TaskFacts, TaskIdLine } from "./task-facts";

/*
 * The whole task, opened from a Due row (17 Dec 2026) — what the row itself is too
 * small to carry: recurrence rule, start/end, proof setting, link.
 *
 * Reads `GET /cleaning/stores/{store}/tasks/{task}`: allowed to the store that runs
 * the task, no head-office rights, and no store list (head office keeps
 * `task-detail-sheet.tsx` for that). READ-ONLY — editing stays on the Tasks tab.
 *
 * Failures, each its own message:
 *  - 404 → "This task does not run at this store." The server answers 404, never
 *    403, for a task of another store (a 403 would confirm it exists). Nothing to
 *    retry, so no Retry button.
 *  - 403 → "You do not have access to this store."
 *  - 401 → the Sign-in button (`CleaningErrorState`; never a silent redirect).
 *  - anything else → the message with Retry.
 * Local state only, no store: a refused call must never paint an error elsewhere.
 */

interface Props {
  storeId: number;
  taskId: number | null;
  /** The row's own label — shown in the header while the record loads or fails. */
  fallbackName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DueTaskSheet({ storeId, taskId, fallbackName, open, onOpenChange }: Props) {
  const t = useTranslations("cleaningChart.taskDetail");
  const tDue = useTranslations("cleaningChart.dueTask");
  const [task, setTask] = useState<StoreTask | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<CleaningError | null>(null);
  // Bumped by "Try again" to re-run the effect for the same task.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open || taskId == null) return;
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setTask(null);
    cleaningService
      .getStoreTask(storeId, taskId, controller.signal)
      .then((row) => !cancelled && setTask(row))
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof CleaningError ? err : new CleaningError(tDue("loadFailed"), "UNKNOWN")
        );
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      controller.abort();
    };
    // `tDue` is stable per locale; the request must not re-run on its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, storeId, taskId, attempt]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="space-y-0 border-b px-6 py-5 pe-14 text-start">
          <SheetTitle className="text-xl leading-snug break-words">
            {task?.name ?? fallbackName ?? t("fallbackTitle")}
          </SheetTitle>
          <SheetDescription className="sr-only">{t("fallbackTitle")}</SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
          {loading && (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <Loader2 className="me-2 h-5 w-5 animate-spin" /> {t("loading")}
            </div>
          )}

          {error &&
            (error.code === "NOT_FOUND" || error.code === "FORBIDDEN" ? (
              // Said plainly, not as a failure card: for a 404 there is nothing to retry.
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border bg-muted/40 p-4 text-sm"
              >
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <p>{error.code === "NOT_FOUND" ? tDue("notFound") : tDue("forbidden")}</p>
              </div>
            ) : (
              <CleaningErrorState error={error} onRetry={() => setAttempt((n) => n + 1)} />
            ))}

          {task && <TaskFacts task={task} />}
        </div>

        {task && (
          <div className="flex items-center justify-between gap-3 border-t bg-muted/20 px-6 py-3">
            <TaskIdLine id={task.id} />
            <p className="text-end text-xs text-muted-foreground">{tDue("readOnly")}</p>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
