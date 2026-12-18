"use client";

import { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, FormError } from "@/components/workbooks/dialog-shell";
import { coursesService } from "@/lib/api/services/courses.service";
import { parseCourseError } from "@/lib/courses/errors";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import type { BuilderLesson, UpdateLessonPayload } from "@/types/courses.types";

const TITLE_MAX = 200;

interface LessonSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: number;
  lesson: BuilderLesson | null;
  onSaved: () => void;
}

/** Name and "required" of a video lesson. Only what changed is sent. */
export function LessonSettingsDialog({ open, onOpenChange, courseId, lesson, onSaved }: LessonSettingsDialogProps) {
  const t = useTranslations("courses.builder.settings");
  const errorText = useCourseErrorText();
  const titleId = useId();

  const [title, setTitle] = useState("");
  const [required, setRequired] = useState(true);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !lesson) return;
    setTitle(lesson.title);
    setRequired(lesson.is_required);
    setTitleError(null);
    setFormError(null);
  }, [open, lesson]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!lesson || busy) return;
    const trimmed = title.trim();
    setFormError(null);
    if (!trimmed) return setTitleError(t("titleRequired"));
    if (trimmed.length > TITLE_MAX) return setTitleError(t("titleTooLong", { max: TITLE_MAX }));
    setTitleError(null);

    const payload: UpdateLessonPayload = {};
    if (trimmed !== lesson.title) payload.title = trimmed;
    if (required !== lesson.is_required) payload.is_required = required;
    if (Object.keys(payload).length === 0) {
      onOpenChange(false);
      return;
    }

    setBusy(true);
    try {
      await coursesService.updateLesson(courseId, lesson.id, payload);
      toast.success(t("saved"));
      onOpenChange(false);
      onSaved();
    } catch (e) {
      const err = parseCourseError(e);
      if (err.code === "VALIDATION" && err.fieldErrors.title) setTitleError(err.fieldErrors.title);
      else setFormError(errorText(err));
      if (err.code === "COURSE_ARCHIVED") onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        className="flex max-h-[90vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-md"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => busy && e.preventDefault()}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
      >
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader className="shrink-0 border-b px-5 py-3 pe-10 text-start">
            <DialogTitle className="font-heading font-semibold">{t("title")}</DialogTitle>
            <DialogDescription className="text-xs">{t("description")}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <FormError message={formError} />
            <Field label={t("fieldTitle")} htmlFor={titleId} required error={titleError}>
              <Input
                id={titleId}
                dir="auto"
                value={title}
                maxLength={TITLE_MAX + 50}
                disabled={busy}
                autoFocus
                aria-invalid={Boolean(titleError)}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{t("requiredLabel")}</p>
                <p className="text-xs text-muted-foreground">{t("requiredHint")}</p>
              </div>
              <Switch checked={required} onCheckedChange={setRequired} disabled={busy} aria-label={t("requiredLabel")} />
            </div>
          </div>
          <DialogFooter className="shrink-0 border-t px-5 py-3">
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
