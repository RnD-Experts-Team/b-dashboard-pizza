"use client";

import { useState } from "react";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { TaskInstance } from "@/types/perfect-day.types";
import { TOUCH_TARGET } from "./constants";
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
      <ul className="space-y-2">
        {tasks.map((task) => (
          <li key={task.id} className="space-y-2 rounded-xl border border-border bg-card p-3">
            <div className="min-w-0">
              <p className="break-words text-sm font-medium">{titleOf(task)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("shows", { time: formatRowTime(task.appears_at, zone, locale) })}</p>
              <p className="text-xs text-muted-foreground">{task.left_for ? t("forName", { name: task.left_for.name }) : t("forStore")}</p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className={`${TOUCH_TARGET} flex-1 gap-1.5`} onClick={() => onEdit(task)}>
                <Pencil aria-hidden="true" />
                {t("edit")}
                <span className="sr-only">{titleOf(task)}</span>
              </Button>
              <Button type="button" variant="outline" className={`${TOUCH_TARGET} flex-1 gap-1.5`} onClick={() => setConfirming(task)}>
                <Trash2 aria-hidden="true" />
                {t("withdraw")}
                <span className="sr-only">{titleOf(task)}</span>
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
