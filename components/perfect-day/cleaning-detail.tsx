"use client";

import { useState } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PhotoThumbs, formatDate } from "@/components/cleaning/cleaning-ui";
import { CompleteTaskForm } from "@/components/cleaning/complete-task-dialog";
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
import { Button } from "@/components/ui/button";
import { CleaningError } from "@/lib/api/services/cleaning.service";
import { canUndoStatus } from "@/lib/cleaning/status";
import { cleaningLabel, cleaningWhen } from "@/lib/perfect-day/cleaning";
import type { CleaningGroupedTask } from "@/lib/perfect-day/sort";
import type { StoreTasks } from "@/lib/hooks/use-store-tasks";
import { CATEGORY_ICON } from "@/lib/perfect-day/icons";
import { TONE_OF } from "./detail/status-tag";
import { HeaderFrame } from "./detail/task-header";
import { StatusIcon, StatusLabel } from "./status-badge";
import { useWhenText } from "./use-when-text";

interface CleaningDetailProps {
  row: CleaningGroupedTask;
  nowMs: number;
  cleaning: StoreTasks["cleaning"];
  /** Called after a completion, or when the form is cancelled. */
  onClose: () => void;
}

/**
 * An AuditApp cleaning task opened from the list: the Cleaning Chart's own
 * completion form (employees, note, photos when the task asks for them) shown in
 * place, or, for a finished one, who did it with its photos and an Undo.
 */
export function CleaningDetail({ row, nowMs, cleaning, onClose }: CleaningDetailProps) {
  const t = useTranslations("perfectDay.cleaning");
  const tFreq = useTranslations("cleaningChart.frequency");
  const whenText = useWhenText();
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const { item } = row.entry;
  const when = cleaningWhen(row.entry, row.status, nowMs);
  // Finished = done (on time or late) or answered "Can't do": shown with who and an Undo.
  const done = canUndoStatus(item.status);

  const undo = async () => {
    setUndoing(true);
    try {
      await cleaning.undoCleaning(item);
      toast.success(t("undone", { name: cleaningLabel(item) }));
      setConfirmUndo(false);
    } catch (err) {
      toast.error(err instanceof CleaningError ? err.message : t("undoFailed"));
    } finally {
      setUndoing(false);
    }
  };

  return (
    <div className="space-y-3">
      <HeaderFrame
        tone={TONE_OF[row.status]}
        area="cleaning"
        icon={CATEGORY_ICON.cleaning}
        kicker={`${t("badge")} · ${tFreq(item.frequency)} · ${item.period[0]} → ${item.period[1]}`}
        title={cleaningLabel(item)}
        facts={
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <StatusIcon status={row.status} />
            <StatusLabel status={row.status} />
            {when && <span>· {whenText(when)}</span>}
          </span>
        }
      />

      {item.description && <p className="text-xs leading-snug text-muted-foreground">{item.description}</p>}

      {done ? (
        <>
          {item.doneBy.length > 0 && (
            <p className="text-[11px] text-muted-foreground">
              {t("doneBy", { names: item.doneBy.join(", ") })}
              {item.doneAt ? ` · ${formatDate(item.doneAt)}` : ""}
            </p>
          )}
          {item.note && <p className="whitespace-pre-line break-words text-xs italic leading-snug">{item.note}</p>}
          <PhotoThumbs photos={item.photos} />
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs" disabled={undoing} onClick={() => setConfirmUndo(true)}>
            <Undo2 className="size-3" aria-hidden="true" />
            {t("undo")}
          </Button>
          <AlertDialog open={confirmUndo} onOpenChange={(open) => !undoing && setConfirmUndo(open)}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("undoTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("undoBody", { name: cleaningLabel(item), date: cleaning.date ?? "" })}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={undoing}>{t("cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-white hover:bg-destructive/90"
                  disabled={undoing}
                  onClick={(e) => {
                    e.preventDefault();
                    void undo();
                  }}
                >
                  {undoing && <Loader2 className="me-1.5 size-4 animate-spin" aria-hidden="true" />}
                  {t("undo")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : (
        <CompleteTaskForm
          key={item.taskId}
          storeCode={cleaning.storeCode}
          date={row.entry.date}
          item={item}
          onComplete={(payload) => cleaning.completeCleaning(item, payload)}
          onClose={onClose}
        />
      )}
    </div>
  );
}
