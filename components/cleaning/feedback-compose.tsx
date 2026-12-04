"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Bell, ClipboardList, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CleaningError } from "@/lib/api/services/cleaning.service";
import { FEEDBACK_MAX_LENGTH } from "@/lib/cleaning/feedback";
import { useCleaningFeedbackStore } from "@/lib/store/cleaning-feedback.store";
import { cn } from "@/lib/utils";
import type { CleaningFeedback } from "@/types/cleaning.types";

/** Select value for "not about one task" (a Radix Select item can't be empty). */
const GENERAL = "general";

/**
 * Compose a message to a store's manager (Dec 2026 guide §4).
 *
 * The message, who wrote it, when, and whether the manager has read it all live
 * in the system — the point is that nothing is said outside the dashboard. The
 * server also notifies the manager; nothing to do for that here.
 *
 * Either pick what it is about (`tasks`, optional) or fix it (`fixedTask`, used
 * by the per-task "Send feedback" button). With neither it is general feedback.
 */
export function FeedbackComposer({
  storeId,
  tasks = [],
  fixedTask = null,
  onSent,
  onCancel,
  className,
}: {
  storeId: number;
  /** Tasks this store runs — offered in the "About" picker. */
  tasks?: { id: number; name: string }[];
  /** The message is about exactly this task (no picker). */
  fixedTask?: { id: number; name: string } | null;
  onSent?: (feedback: CleaningFeedback) => void;
  /** Shows a Cancel button next to Send (dialog use). */
  onCancel?: () => void;
  className?: string;
}) {
  const t = useTranslations("cleaningChart.feedback.compose");
  const tToast = useTranslations("cleaningChart.feedback.toasts");
  const send = useCleaningFeedbackStore((s) => s.send);

  const [body, setBody] = useState("");
  const [taskId, setTaskId] = useState<string>(GENERAL);
  const [sending, setSending] = useState(false);
  // Unique per instance: the same composer can be on the Feedback tab and in a
  // task dialog at once, and duplicate ids would point both labels at one field.
  const uid = useId();
  const bodyId = `${uid}-body`;
  const aboutId = `${uid}-about`;

  // The box is disabled while sending, which drops focus. Give it back when the
  // send ends (sent or failed) so the next message — or the retry — can be typed
  // straight away.
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const wasSending = useRef(false);
  useEffect(() => {
    if (wasSending.current && !sending) bodyRef.current?.focus();
    wasSending.current = sending;
  }, [sending]);

  const trimmed = body.trim();
  const canSend = trimmed.length > 0 && !sending;
  const nearLimit = body.length > FEEDBACK_MAX_LENGTH * 0.9;

  const submit = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      const created = await send(storeId, {
        body: trimmed,
        cleaningTaskId: fixedTask ? fixedTask.id : taskId === GENERAL ? null : Number(taskId),
      });
      toast.success(tToast("sent"));
      setBody("");
      setTaskId(GENERAL);
      onSent?.(created);
    } catch (err) {
      toast.error(err instanceof CleaningError ? err.message : tToast("sendFailed"));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={cn("space-y-4", className)}>
      {fixedTask ? (
        <p className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium">
          <ClipboardList className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{t("aboutTask", { task: fixedTask.name })}</span>
        </p>
      ) : (
        tasks.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor={aboutId}>{t("aboutLabel")}</Label>
            <Select value={taskId} onValueChange={setTaskId} disabled={sending}>
              <SelectTrigger id={aboutId} className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              {/* Opens below the field so the "About" label stays readable. */}
              <SelectContent position="popper" align="start" sideOffset={4}>
                <SelectItem value={GENERAL}>{t("general")}</SelectItem>
                {tasks.map((task) => (
                  <SelectItem key={task.id} value={String(task.id)}>
                    {task.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )
      )}

      <div className="space-y-1.5">
        <Label htmlFor={bodyId} className="sr-only">
          {t("messageLabel")}
        </Label>
        <Textarea
          id={bodyId}
          ref={bodyRef}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl/Cmd + Enter sends, like most message boxes.
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void submit();
            }
          }}
          maxLength={FEEDBACK_MAX_LENGTH}
          rows={5}
          className="resize-none"
          placeholder={t("placeholder")}
          disabled={sending}
        />
        {/* One quiet line under the box: what happens on send, and how much room is left. */}
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Bell className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{t("notifyHint")}</span>
          </span>
          <span
            className={cn(
              "shrink-0 tabular-nums",
              nearLimit && "font-medium text-foreground"
            )}
          >
            {t("counter", { count: body.length, max: FEEDBACK_MAX_LENGTH })}
          </span>
        </div>
      </div>

      {/* In the tab the button is full width (it is the card's one action); in a
          dialog Cancel sits beside it. */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={sending}>
            {t("cancel")}
          </Button>
        )}
        <Button
          type="button"
          onClick={() => void submit()}
          disabled={!canSend}
          className={cn(!onCancel && "w-full")}
        >
          {sending ? (
            <Loader2 className="me-2 h-4 w-4 animate-spin" />
          ) : (
            <Send className="me-2 h-4 w-4 rtl:-scale-x-100" />
          )}
          {t("send")}
        </Button>
      </div>
    </div>
  );
}

/** The same composer in a dialog — opened from a task row, with that task fixed. */
export function FeedbackComposeDialog({
  open,
  onOpenChange,
  storeId,
  storeName,
  task,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: number;
  storeName?: string | null;
  task: { id: number; name: string } | null;
}) {
  const t = useTranslations("cleaningChart.feedback.dialog");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{task ? t("title", { task: task.name }) : t("titleGeneral")}</DialogTitle>
          <DialogDescription>
            {storeName ? t("description", { store: storeName }) : t("descriptionNoStore")}
          </DialogDescription>
        </DialogHeader>
        {/* Keyed by task so each row starts with an empty draft. */}
        <FeedbackComposer
          key={task?.id ?? "general"}
          storeId={storeId}
          fixedTask={task}
          onSent={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
