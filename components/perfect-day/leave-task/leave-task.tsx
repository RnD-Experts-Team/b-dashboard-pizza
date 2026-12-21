"use client";

import { ChevronLeft, ClipboardPen, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { LeaveTaskBody, type LeaveTaskBodyProps } from "./leave-task-body";

export interface LeaveTaskDialogProps extends LeaveTaskBodyProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface LeaveTaskViewProps extends LeaveTaskBodyProps {
  onBack: () => void;
}

/** "Leave a task" as a small dialog (the Perfect Day page). */
export function LeaveTaskDialog({ open, onOpenChange, store, onChanged }: LeaveTaskDialogProps) {
  const t = useTranslations("perfectDay.leaveTask");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[440px]">
        <div className="flex items-start gap-3 px-4 pb-3 pt-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
            <ClipboardPen className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-[17px]">{t("title")}</DialogTitle>
            <DialogDescription className="mt-1 text-[12.5px]">{t("hint")}</DialogDescription>
          </div>
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0">
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">{t("close")}</span>
            </Button>
          </DialogClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <LeaveTaskBody store={store} onChanged={onChanged} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The same form and list as a full-height view for the Screens panel and the floating button: one column and a back arrow. */
export function LeaveTaskView({ onBack, store, onChanged }: LeaveTaskViewProps) {
  const t = useTranslations("perfectDay.leaveTask");
  return (
    <div className="flex h-full min-h-0 w-95 max-w-full flex-col bg-background">
      <header className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" onClick={onBack}>
          <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          <span className="sr-only">{t("back")}</span>
        </Button>
        <h2 className="min-w-0 flex-1 truncate font-heading text-sm font-semibold">{t("title")}</h2>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <LeaveTaskBody store={store} onChanged={onChanged} />
      </div>
    </div>
  );
}
