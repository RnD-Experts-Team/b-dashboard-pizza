"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Info, Loader2 } from "lucide-react";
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
import {
  NOT_DONE_API_FIELD,
  NOT_DONE_NOTE_MAX,
  NOT_DONE_REASONS,
  isNoteRequired,
  isNotDoneReasonCode,
  validateNotDone,
  type NotDoneField,
} from "@/lib/cleaning/not-done";
import { cn } from "@/lib/utils";
import type { DeclareNotDonePayload, DueItem, NotDoneReasonCode } from "@/types/cleaning.types";

type FieldErrors = Partial<Record<NotDoneField | "state", string>>;

interface FormProps {
  date: string;
  item: Pick<DueItem, "label">;
  onDeclare: (payload: DeclareNotDonePayload) => Promise<void>;
  /** After a successful save, or on Cancel. */
  onClose: () => void;
  /** Lets the host refuse to close while a request is in flight. */
  onBusyChange?: (busy: boolean) => void;
}

/**
 * "Can't Do" — the manager says a still-open task will not be done, and why.
 *
 * Four hard-coded reasons; only "Other" requires a note. The server's answers
 * are shown under the field they belong to (`reason_code`, `reason_note`), and a
 * `state` error means the task is already complete for this period — Undo first.
 */
export function NotDoneForm({ date, item, onDeclare, onClose, onBusyChange }: FormProps) {
  const t = useTranslations("cleaningChart.notDone");
  const [reasonCode, setReasonCode] = useState<NotDoneReasonCode | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const uid = useId();
  const reasonId = `${uid}-reason`;
  const noteId = `${uid}-note`;

  const noteRequired = isNoteRequired(reasonCode);
  const nearLimit = note.length > NOT_DONE_NOTE_MAX * 0.9;

  const setBusy = (busy: boolean) => {
    setSaving(busy);
    onBusyChange?.(busy);
  };

  const messageFor = (field: NotDoneField, problem: "required" | "tooLong"): string => {
    if (field === "reasonCode") return t("errors.reasonRequired");
    return problem === "tooLong"
      ? t("errors.noteTooLong", { max: NOT_DONE_NOTE_MAX })
      : t("errors.noteRequired");
  };

  const submit = async () => {
    if (saving) return;
    const problems = validateNotDone({ reasonCode, note });
    const found: FieldErrors = {};
    (Object.keys(problems) as NotDoneField[]).forEach((field) => {
      found[field] = messageFor(field, problems[field]!);
    });
    setErrors(found);
    if (Object.keys(found).length > 0 || !reasonCode) return;

    setBusy(true);
    try {
      await onDeclare({ date, reasonCode, reasonNote: note.trim() || undefined });
      toast.success(t("toasts.saved", { label: item.label }));
      onClose();
    } catch (err) {
      if (err instanceof CleaningError) {
        // Put the server's words under the field they are about.
        const fromServer: FieldErrors = {};
        for (const [apiField, messages] of Object.entries(err.fieldErrors ?? {})) {
          const field = NOT_DONE_API_FIELD[apiField];
          if (!field) continue;
          fromServer[field] =
            field === "state" ? t("errors.alreadyComplete") : (messages[0] ?? err.message);
        }
        if (Object.keys(fromServer).length > 0) {
          setErrors(fromServer);
          // The "already complete" case has no field to sit under — say it loudly.
          if (fromServer.state) toast.error(fromServer.state);
        } else {
          toast.error(
            err.code === "FORBIDDEN" ? t("toasts.forbidden") : err.message || t("toasts.failed")
          );
        }
      } else {
        toast.error(t("toasts.failed"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {errors.state && (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {errors.state}
        </p>
      )}

      <div className="space-y-1.5">
        <Label htmlFor={reasonId}>
          {t("reasonLabel")} <span className="text-destructive">*</span>
        </Label>
        <Select
          value={reasonCode ?? undefined}
          onValueChange={(value) => {
            if (!isNotDoneReasonCode(value)) return;
            setReasonCode(value);
            setErrors((prev) => ({ ...prev, reasonCode: undefined, state: undefined }));
          }}
          disabled={saving}
        >
          <SelectTrigger
            id={reasonId}
            className="w-full"
            aria-invalid={errors.reasonCode ? true : undefined}
          >
            <SelectValue placeholder={t("reasonPlaceholder")} />
          </SelectTrigger>
          {/* Opens below the field so its label stays readable. */}
          <SelectContent position="popper" align="start" sideOffset={4}>
            {NOT_DONE_REASONS.map((reason) => (
              <SelectItem key={reason.code} value={reason.code}>
                {t(`reasons.${reason.labelKey}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.reasonCode && <p className="text-xs text-destructive">{errors.reasonCode}</p>}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={noteId}>
          {t("noteLabel")}{" "}
          {noteRequired ? (
            <span className="text-xs font-normal text-destructive">{t("noteRequired")}</span>
          ) : (
            <span className="text-xs font-normal text-muted-foreground">{t("noteOptional")}</span>
          )}
        </Label>
        <Textarea
          id={noteId}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            if (errors.reasonNote) setErrors((prev) => ({ ...prev, reasonNote: undefined }));
          }}
          rows={3}
          className="resize-none"
          placeholder={t("notePlaceholder")}
          disabled={saving}
          aria-invalid={errors.reasonNote ? true : undefined}
        />
        <div className="flex items-start justify-between gap-3">
          {errors.reasonNote ? (
            <p className="text-xs text-destructive">{errors.reasonNote}</p>
          ) : (
            <span />
          )}
          {nearLimit && (
            <span className="shrink-0 text-xs tabular-nums font-medium">
              {note.length}/{NOT_DONE_NOTE_MAX}
            </span>
          )}
        </div>
      </div>

      <p className="flex items-start gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>{t("hint")}</span>
      </p>

      <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end")}>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          {t("cancel")}
        </Button>
        <Button type="button" onClick={() => void submit()} disabled={saving}>
          {saving && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
          {t("submit")}
        </Button>
      </div>
    </div>
  );
}

/** The form in a dialog, opened from a task row. Keyed by task so every open starts empty. */
export function NotDoneDialog({
  open,
  onOpenChange,
  date,
  item,
  onDeclare,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  item: DueItem;
  onDeclare: (payload: DeclareNotDonePayload) => Promise<void>;
}) {
  const t = useTranslations("cleaningChart.notDone");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(o) => (o || !busy) && onOpenChange(o)}>
      <DialogContent
        className="sm:max-w-md"
        showCloseButton={!busy}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
        onInteractOutside={(e) => busy && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("title", { label: item.label })}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <NotDoneForm
          key={item.taskId}
          date={date}
          item={item}
          onDeclare={onDeclare}
          onClose={() => onOpenChange(false)}
          onBusyChange={setBusy}
        />
      </DialogContent>
    </Dialog>
  );
}
