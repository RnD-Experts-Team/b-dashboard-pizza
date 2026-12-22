"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Pencil, Store as StoreIcon, Trash2 } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cleaningService, CleaningError } from "@/lib/api/services/cleaning.service";
import type { CleaningTask } from "@/types/cleaning.types";
import { TaskFacts, TaskIdLine } from "./task-facts";

/*
 * HEAD-OFFICE task sheet (Tasks tab): the task plus every store it runs at, with
 * Edit / Delete. Reads `GET /cleaning/tasks/{id}` — a store manager's read-only
 * view of one task (opened from a Due row) is `due-task-sheet.tsx`, which leaves
 * the store list out on purpose. The facts themselves are shared (`task-facts.tsx`).
 */

interface Props {
  taskId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Show an Edit action in the header, wired to the caller's edit dialog. */
  onEdit?: () => void;
  /** Show a Delete action in the header, wired to the caller's confirm dialog. */
  onDelete?: () => void;
}

export function TaskDetailSheet({ taskId, open, onOpenChange, onEdit, onDelete }: Props) {
  const t = useTranslations("cleaningChart.taskDetail");
  const [task, setTask] = useState<CleaningTask | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || taskId == null) return;
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setTask(null);
    cleaningService
      .getTask(taskId, controller.signal)
      .then((t) => !cancelled && setTask(t))
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof CleaningError ? err.message : t("loadFailed"));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, taskId]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="space-y-0 border-b px-6 py-5 pe-14 text-start">
          <SheetTitle className="text-xl leading-snug break-words">
            {task?.name ?? t("fallbackTitle")}
          </SheetTitle>
          <SheetDescription className="sr-only">{t("fallbackTitle")}</SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
          {loading && (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <Loader2 className="me-2 h-5 w-5 animate-spin" /> {t("loading")}
            </div>
          )}
          {error && <p className="py-6 text-sm text-destructive">{error}</p>}

          {task && (
            <div className="space-y-6">
              <TaskFacts task={task} />

              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 px-1 text-xs font-semibold text-muted-foreground">
                  <StoreIcon className="h-3.5 w-3.5" /> {t("assignedStores", { count: task.stores.length })}
                </h3>
                {task.stores.length === 0 ? (
                  <p className="px-1 text-sm text-muted-foreground">{t("noStoresAssigned")}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {task.stores.map((s) => (
                      <Badge key={s.id} variant="outline" className="font-normal">
                        {s.name}
                      </Badge>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        {task && (
          <div className="flex items-center justify-between gap-3 border-t bg-muted/20 px-6 py-3">
            <TaskIdLine id={task.id} />
            {(onEdit || onDelete) && (
              <div className="flex items-center gap-2">
                {onDelete && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={onDelete}
                  >
                    <Trash2 className="me-1.5 h-3.5 w-3.5" />
                    {t("deleteTitle")}
                  </Button>
                )}
                {onEdit && (
                  <Button size="sm" onClick={onEdit}>
                    <Pencil className="me-1.5 h-3.5 w-3.5" />
                    {t("edit")}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
