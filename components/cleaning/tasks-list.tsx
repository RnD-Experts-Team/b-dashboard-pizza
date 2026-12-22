"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ChevronRight, ClipboardList, Clock, Loader2, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { CleaningError } from "@/lib/api/services/cleaning.service";
import { useCleaningSettings } from "@/lib/hooks/use-cleaning-settings";
import type { CleaningTask, UpdateTaskPayload } from "@/types/cleaning.types";
import { formatDate } from "./cleaning-ui";
import { TaskDetailSheet } from "./task-detail-sheet";
import { EditTaskDialog } from "./edit-task-dialog";
import { TaskLinkButton } from "./task-link-button";

interface Props {
  tasks: CleaningTask[];
  onUpdateTask: (taskId: number, payload: UpdateTaskPayload) => Promise<unknown>;
  onDeleteTask: (taskId: number) => Promise<void>;
}

export function TasksList({ tasks, onUpdateTask, onDeleteTask }: Props) {
  const t = useTranslations("cleaningChart");
  const [activeId, setActiveId] = useState<number | null>(null);
  const [editTaskId, setEditTaskId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CleaningTask | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingProofId, setTogglingProofId] = useState<number | null>(null);
  const { dueTimeEnabled } = useCleaningSettings();

  /**
   * One-click proof toggle. Sends ONLY `photo_required` — never `frequency` —
   * so the server has nothing to re-derive it from and the choice sticks.
   */
  const toggleProof = async (task: CleaningTask) => {
    setTogglingProofId(task.id);
    try {
      await onUpdateTask(task.id, { photo_required: !task.photoRequired });
      toast.success(
        t(task.photoRequired ? "tasks.toasts.proofNotNeeded" : "tasks.toasts.proofRequired", {
          name: task.name,
        })
      );
    } catch (err) {
      toast.error(err instanceof CleaningError ? err.message : t("tasks.toasts.proofFailed"));
    } finally {
      setTogglingProofId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteTask(deleteTarget.id);
      toast.success(t("tasks.toasts.deleted", { name: deleteTarget.name }));
      setDeleteTarget(null);
      if (activeId === deleteTarget.id) setActiveId(null);
    } catch (err) {
      toast.error(err instanceof CleaningError ? err.message : t("tasks.toasts.deleteFailed"));
    } finally {
      setDeleting(false);
    }
  };

  if (tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
        <ClipboardList className="h-8 w-8 text-muted-foreground" />
        <div className="space-y-1">
          <p className="text-sm font-medium">{t("tasks.empty.title")}</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            {t("tasks.empty.description")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("tasks.table.task")}</TableHead>
              <TableHead className="hidden sm:table-cell">{t("tasks.table.frequency")}</TableHead>
              <TableHead className="hidden lg:table-cell">{t("tasks.table.weight")}</TableHead>
              <TableHead className="hidden md:table-cell">{t("tasks.table.proof")}</TableHead>
              {dueTimeEnabled && (
                <TableHead className="hidden md:table-cell">{t("tasks.table.finishBy")}</TableHead>
              )}
              <TableHead className="hidden md:table-cell">{t("tasks.table.starts")}</TableHead>
              <TableHead className="hidden lg:table-cell">{t("tasks.table.stores")}</TableHead>
              <TableHead className="text-end">{t("tasks.table.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tasks.map((task) => (
              <TableRow
                key={task.id}
                className="cursor-pointer"
                onClick={() => setActiveId(task.id)}
              >
                <TableCell className="font-medium">
                  <div className="flex items-center gap-1.5">
                    <span>{task.name}</span>
                    {/* The row itself opens the detail sheet, so the link must not. */}
                    <TaskLinkButton link={task.link} stopPropagation labeled />
                  </div>
                  {task.description && (
                    <p className="max-w-xs truncate text-xs text-muted-foreground">
                      {task.description}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground sm:hidden">
                    {t(`frequency.${task.frequency}`)} ·{" "}
                    {task.stores.length === 1
                      ? t("tasks.storeCount", { count: task.stores.length })
                      : t("tasks.storeCountPlural", { count: task.stores.length })}
                  </p>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {t(`frequency.${task.frequency}`)}
                  {task.frequency === "hourly" && task.intervalHours
                    ? ` ${t("tasks.everyHoursSuffix", { hours: task.intervalHours })}`
                    : ""}
                </TableCell>
                <TableCell className="hidden lg:table-cell">{task.weight ?? "—"}</TableCell>
                <TableCell className="hidden md:table-cell">
                  {/* stopPropagation: the row itself opens the detail sheet. */}
                  <div
                    className="flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Switch
                      checked={task.photoRequired}
                      disabled={togglingProofId === task.id}
                      onCheckedChange={() => void toggleProof(task)}
                      aria-label={t("tasks.proofToggleLabel", { name: task.name })}
                    />
                    <span className="whitespace-nowrap text-xs text-muted-foreground">
                      {task.photoRequired
                        ? t("tasks.photoRequiredShort")
                        : t("tasks.photoOptionalShort")}
                    </span>
                  </div>
                </TableCell>
                {dueTimeEnabled && (
                  <TableCell className="hidden whitespace-nowrap md:table-cell">
                    {task.dueTime && task.frequency !== "hourly" ? (
                      <span className="inline-flex items-center gap-1.5 text-sm tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        {task.dueTime}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                )}
                <TableCell className="hidden whitespace-nowrap md:table-cell">
                  {formatDate(task.startsAt)}
                </TableCell>
                <TableCell className="hidden lg:table-cell">{task.stores.length}</TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title={t("tasks.editTitle")}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditTaskId(task.id);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      title={t("tasks.deleteTitle")}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(task);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <TaskDetailSheet
        taskId={activeId}
        open={activeId != null}
        onOpenChange={(o) => !o && setActiveId(null)}
        onEdit={
          activeId != null
            ? () => {
                setEditTaskId(activeId);
                setActiveId(null);
              }
            : undefined
        }
        onDelete={
          activeId != null
            ? () => {
                const task = tasks.find((x) => x.id === activeId);
                if (task) setDeleteTarget(task);
              }
            : undefined
        }
      />

      <EditTaskDialog
        taskId={editTaskId}
        open={editTaskId != null}
        onOpenChange={(o) => !o && setEditTaskId(null)}
        onUpdate={onUpdateTask}
      />

      {/* Confirm delete (soft delete: removed from Due, history/completions kept) */}
      <AlertDialog
        open={deleteTarget != null}
        onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("tasks.deleteDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("tasks.deleteDialog.description", { name: deleteTarget?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
