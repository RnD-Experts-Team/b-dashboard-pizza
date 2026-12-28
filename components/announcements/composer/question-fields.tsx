"use client";

import { useId, useState } from "react";
import { CircleHelp } from "lucide-react";
import { useTranslations } from "next-intl";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ANSWER_MIN,
  QUESTION_TEXT_MAX,
  emptyQuestionForm,
  type QuestionFormState,
} from "@/lib/announcements/question-form";

export interface QuestionFieldsProps {
  question: QuestionFormState | null;
  onChange: (question: QuestionFormState | null) => void;
  /**
   * The post already has a question on the server. `answers` is how many
   * answers it holds (`null` = the list did not say). Removing it deletes them.
   */
  existing: { answers: number | null } | null;
  /** Why the question can't be saved: our own check after a save was tried, or the server's message (any `question.*` key). */
  error?: string | null;
  disabled?: boolean;
}

/**
 * The question part of the composer: one checkbox, the question text and a
 * Required box (off by default, so a new question is optional; on = the post
 * stays in the popup until it is answered). Answers need {ANSWER_MIN}+
 * characters. Taking away a question that has answers asks first, because
 * saving deletes them all.
 */
export function QuestionFields({
  question,
  onChange,
  existing,
  error,
  disabled = false,
}: QuestionFieldsProps) {
  const t = useTranslations("announcements.composer.question");
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const [confirmRemove, setConfirmRemove] = useState(false);

  const needsConfirm = existing !== null && (existing.answers === null || existing.answers > 0);

  const toggle = (checked: boolean) => {
    if (checked) {
      onChange(question ?? emptyQuestionForm());
      requestAnimationFrame(() => document.getElementById(id("text"))?.focus());
      return;
    }
    if (needsConfirm) setConfirmRemove(true);
    else onChange(null);
  };

  const errorText = error ?? null;

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex items-start gap-3">
        <Checkbox
          id={id("on")}
          checked={question !== null}
          onCheckedChange={(value) => toggle(value === true)}
          disabled={disabled}
          aria-describedby={id("hint")}
          className="mt-0.5"
        />
        <div className="min-w-0 space-y-0.5">
          <Label htmlFor={id("on")} className="flex items-center gap-1.5 leading-snug">
            <CircleHelp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            {t("toggle", { min: ANSWER_MIN })}
          </Label>
          <p id={id("hint")} className="text-xs text-muted-foreground">
            {t("hint", { min: ANSWER_MIN })}
          </p>
        </div>
      </div>

      {question && (
        <div className="min-w-0 space-y-1.5 ps-7">
          <Label htmlFor={id("text")}>{t("text")}</Label>
          <Input
            id={id("text")}
            value={question.text}
            onChange={(event) => onChange({ ...question, text: event.target.value })}
            maxLength={QUESTION_TEXT_MAX}
            placeholder={t("placeholder")}
            disabled={disabled}
            autoComplete="off"
            aria-invalid={errorText ? true : undefined}
            aria-describedby={errorText ? id("error") : undefined}
          />
          <div className="flex items-start gap-2.5 pt-1.5">
            <Checkbox
              id={id("required")}
              checked={question.required}
              onCheckedChange={(value) => onChange({ ...question, required: value === true })}
              disabled={disabled}
              aria-describedby={id("required-hint")}
              className="mt-0.5"
            />
            <div className="min-w-0 space-y-0.5">
              <Label htmlFor={id("required")} className="leading-snug">
                {t("required")}
              </Label>
              <p id={id("required-hint")} className="text-xs text-muted-foreground">
                {t("requiredHint")}
              </p>
            </div>
          </div>
          {existing && (
            <p className="text-xs text-muted-foreground">
              {existing.answers === null ? t("keepAnswers") : t("keepAnswersCount", { count: existing.answers })}
            </p>
          )}
        </div>
      )}

      {errorText && (
        <p id={id("error")} role="alert" className="text-xs break-words text-destructive ps-7">
          {errorText}
        </p>
      )}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("removeConfirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {existing?.answers
                ? t("removeConfirm.withAnswers", { count: existing.answers })
                : t("removeConfirm.unknown")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("removeConfirm.keep")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => onChange(null)}
            >
              {t("removeConfirm.remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
