"use client";

import { useState } from "react";
import { Clock, Loader2, Pencil, Store, Trash2, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { TaskInstance } from "@/types/perfect-day.types";
import { formatRowTime } from "./store-time";

interface LeftTasksListProps {
  tasks: TaskInstance[];
  /** The store's zone (null = the browser's), so "shows up" reads in store time. */
  zone: string | null;
  onEdit: (task: TaskInstance) => void;
  /** Withdraws the task; rejects when it could not. */
  onWithdraw: (task: TaskInstance) => Promise<void>;
}

const titleOf = (task: TaskInstance): string => task.title ?? task.template.name;

/** "Tasks I left": the upcoming ones, each with Edit and Withdraw (after a confirmation). */
export function LeftTasksList({ tasks, zone, onEdit, onWithdraw }: LeftTasksListProps) {
  const t = useTranslations("perfectDay.leaveTask.list");
  const locale = useLocale();
  const [confirming, setConfirming] = useState<TaskInstance | null>(null);
  const [pending, setPending] = useState(false);

  const withdraw = async () => {
    if (!confirming) return;
    setPending(true);
    try {
      await onWithdraw(confirming);
      setConfirming(null);
    } catch {
      // The parent has shown why; the question stays so it can be tried again or dismissed.
    } finally {
      setPending(false);
    }
  };

  if (tasks.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
        <p className="text-sm font-medium">{t("empty")}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t("emptyHint")}</p>
      </div>
    );
  }

  return (
    <>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {tasks.map((task) => (
          <li key={task.id} className="flex items-start gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium">{titleOf(task)}</p>
              {task.details && <p className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground">{task.details}</p>}
              <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3 shrink-0" aria-hidden="true" />
                  {t("shows", { time: formatRowTime(task.appears_at, zone, locale) })}
                </span>
                <span className="inline-flex items-center gap-1">
                  {task.left_for ? <UserRound className="size-3 shrink-0" aria-hidden="true" /> : <Store className="size-3 shrink-0" aria-hidden="true" />}
                  {task.left_for ? t("forName", { name: task.left_for.name }) : t("forStore")}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button type="button" variant="ghost" size="icon" className="size-10" onClick={() => onEdit(task)}>
                <Pencil className="size-4" aria-hidden="true" />
                <span className="sr-only">
                  {t("edit")} {titleOf(task)}
                </span>
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-10" onClick={() => setConfirming(task)}>
                <Trash2 className="size-4" aria-hidden="true" />
                <span className="sr-only">
                  {t("withdraw")} {titleOf(task)}
                </span>
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && !pending && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{confirming ? t("confirmBody", { title: titleOf(confirming) }) : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("keep")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                void withdraw();
              }}
            >
              {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
              {t("confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
