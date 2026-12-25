"use client";

import { useRef } from "react";
import { ChevronLeft, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ACTION_ICON } from "@/lib/perfect-day/icons";
import type { ReportInput, ReportItTemplate, TaskInstance } from "@/types/perfect-day.types";
import { PickerBody } from "./picker-body";

const ReportIcon = ACTION_ICON.report;

/** What the dialog and the panel view both take. */
export interface SomethingHappenedProps {
  /** The day's tasks of the store: today's reports at the bottom and the recent chips come from them. */
  tasks: TaskInstance[];
  reportIt: ReportItTemplate[];
  /** Scroll to this report's card and highlight it ("Report again"). */
  focusTemplateId?: number | null;
  /**
   * Store NUMBER for the last-7-days lookup behind "Used recently at this store".
   * Optional: it defaults to the store of `tasks[0]`, which is enough once the day has any task.
   */
  storeId?: string | null;
  /** `useStoreTasks().report`: creates the task and resolves to it. */
  report: (templateId: number, input: ReportInput) => Promise<TaskInstance>;
  /** `useStoreTasks().cancel`: Undo on the toast. */
  cancel: (task: TaskInstance) => Promise<unknown>;
  /** Called with the new task after the dialog / view has closed, to open it. */
  onCreated: (task: TaskInstance) => void;
}

export interface SomethingHappenedDialogProps extends SomethingHappenedProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface SomethingHappenedViewProps extends SomethingHappenedProps {
  onBack: () => void;
}

/**
 * "Something happened" as a wide dialog (the page), so every report shows without a long scroll. Two clicks: the button that opened it, then a type chip
 * or a type-less card, which creates the task, closes the dialog, calls `onCreated` and toasts with an Undo.
 */
export function SomethingHappenedDialog({ open, onOpenChange, ...picker }: SomethingHappenedDialogProps) {
  const t = useTranslations("perfectDay.happened");
  const searchRef = useRef<HTMLInputElement>(null);
  const keepFocusOnCard = picker.focusTemplateId != null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[min(54rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-3xl lg:max-w-5xl"
        onOpenAutoFocus={(e) => {
          if (keepFocusOnCard) return;
          e.preventDefault();
          searchRef.current?.focus();
        }}
      >
        <div className="flex items-start gap-3 px-4.5 pb-3 pt-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
            <ReportIcon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-[17px]">{t("title")}</DialogTitle>
            <DialogDescription className="mt-1 text-[12.5px]">{t("hint")}</DialogDescription>
          </div>
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0">
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">{t("close")}</span>
            </Button>
          </DialogClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PickerBody {...picker} narrow={false} searchRef={searchRef} onDone={() => onOpenChange(false)} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The same picker as a full-height view for the 380 px Screens panel: one column and a back arrow.
 * Creating a report goes back (`onBack`) before `onCreated` runs.
 */
export function SomethingHappenedView({ onBack, ...picker }: SomethingHappenedViewProps) {
  const t = useTranslations("perfectDay.happened");
  const searchRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex h-full min-h-0 w-95 max-w-full flex-col bg-background">
      <header className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" onClick={onBack}>
          <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          <span className="sr-only">{t("back")}</span>
        </Button>
        <h2 className="min-w-0 flex-1 truncate font-heading text-sm font-semibold">{t("title")}</h2>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto pt-3">
        <PickerBody {...picker} narrow searchRef={searchRef} onDone={onBack} />
      </div>
    </div>
  );
}
