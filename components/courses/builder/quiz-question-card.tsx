"use client";

import { ArrowDown, ArrowUp, Check, Copy, Plus, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  QUIZ_LIMITS,
  blankOption,
  quizFieldId,
  withCorrectToggled,
  withQuestionType,
  type QuestionDraft,
  type QuestionErrors,
} from "@/lib/courses/quiz-draft";
import type { QuestionType } from "@/types/courses.types";

interface QuizQuestionCardProps {
  question: QuestionDraft;
  index: number;
  total: number;
  errors?: QuestionErrors;
  /** A sentence from the server (`QUIZ_INVALID`) about this question. */
  serverMessage?: string | null;
  disabled?: boolean;
  onChange: (next: QuestionDraft) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

const TYPES: readonly QuestionType[] = ["single", "multiple"];

/** The "this is a right answer" mark: a round radio for one answer, a square checkbox for several. */
function CorrectMark({
  type,
  checked,
  label,
  disabled,
  onToggle,
}: {
  type: QuestionType;
  checked: boolean;
  label: string;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role={type === "single" ? "radio" : "checkbox"}
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
        type === "single" ? "rounded-full" : "rounded",
        checked
          ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500"
          : "border-input bg-background hover:border-foreground/40",
      )}
    >
      {checked && <Check className="h-3 w-3" aria-hidden />}
    </button>
  );
}

export function QuizQuestionCard({
  question,
  index,
  total,
  errors,
  serverMessage,
  disabled,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
}: QuizQuestionCardProps) {
  const t = useTranslations("courses.builder.quiz");
  const hasProblem = Boolean(
    errors?.text || errors?.points || errors?.options || errors?.correct || serverMessage ||
      (errors && Object.keys(errors.optionText).length > 0),
  );

  const setOption = (key: string, text: string) =>
    onChange({ ...question, options: question.options.map((o) => (o.key === key ? { ...o, text } : o)) });
  const removeOption = (key: string) =>
    onChange({ ...question, options: question.options.filter((o) => o.key !== key) });

  const optionError = (code: "required" | "tooLong" | undefined) =>
    code === "required"
      ? t("errors.optionRequired")
      : code === "tooLong"
        ? t("errors.optionTooLong", { max: QUIZ_LIMITS.optionTextMax })
        : null;

  return (
    <section
      id={quizFieldId.question(question.key)}
      aria-label={t("questionN", { n: index + 1 })}
      className={cn("scroll-mt-4 rounded-lg border bg-card p-3", hasProblem && "border-destructive/50")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 min-w-6 items-center justify-center rounded-full border bg-muted/50 px-1.5 text-xs font-medium tabular-nums">
            {index + 1}
          </span>
          <div role="radiogroup" aria-label={t("questionType")} className="inline-flex rounded-md border p-0.5">
            {TYPES.map((type) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={question.type === type}
                disabled={disabled}
                onClick={() => onChange(withQuestionType(question, type))}
                className={cn(
                  "rounded px-2 py-0.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  question.type === type ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(type === "single" ? "typeSingle" : "typeMultiple")}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={disabled || index === 0} onClick={() => onMove(-1)} aria-label={t("moveUp")} title={t("moveUp")}>
            <ArrowUp className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={disabled || index === total - 1} onClick={() => onMove(1)} aria-label={t("moveDown")} title={t("moveDown")}>
            <ArrowDown className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={disabled || total >= QUIZ_LIMITS.questionsMax} onClick={onDuplicate} aria-label={t("duplicate")} title={t("duplicate")}>
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={disabled || total <= QUIZ_LIMITS.questionsMin} onClick={onRemove} aria-label={t("removeQuestion")} title={t("removeQuestion")}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {serverMessage && (
        <p role="alert" className="mt-2 text-xs font-medium text-destructive">
          {serverMessage}
        </p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_96px]">
        <div className="space-y-1">
          <Textarea
            id={quizFieldId.questionText(question.key)}
            dir="auto"
            value={question.text}
            rows={2}
            disabled={disabled}
            placeholder={t("questionPlaceholder")}
            aria-label={t("questionText")}
            aria-invalid={Boolean(errors?.text)}
            onChange={(e) => onChange({ ...question, text: e.target.value })}
          />
          {errors?.text && (
            <p className="text-[11px] text-destructive">
              {errors.text === "required" ? t("errors.questionRequired") : t("errors.questionTooLong", { max: QUIZ_LIMITS.questionTextMax })}
            </p>
          )}
        </div>
        <div className="space-y-1">
          <label htmlFor={quizFieldId.points(question.key)} className="text-[11px] font-medium text-muted-foreground">
            {t("points")}
          </label>
          <Input
            id={quizFieldId.points(question.key)}
            inputMode="numeric"
            value={question.points}
            disabled={disabled}
            className="h-9 tabular-nums"
            aria-invalid={Boolean(errors?.points)}
            onChange={(e) => onChange({ ...question, points: e.target.value.replace(/[^\d]/g, "").slice(0, 3) })}
          />
          {errors?.points && (
            <p className="text-[11px] text-destructive">
              {t("errors.pointsInvalid", { min: QUIZ_LIMITS.pointsMin, max: QUIZ_LIMITS.pointsMax })}
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 space-y-2" role={question.type === "single" ? "radiogroup" : "group"} aria-label={t("options")}>
        <p className="text-[11px] text-muted-foreground">
          {t(question.type === "single" ? "hintSingle" : "hintMultiple")}
        </p>
        {question.options.map((option, optionIndex) => {
          const message = optionError(errors?.optionText[option.key]);
          return (
            <div key={option.key} className="space-y-1">
              <div className="flex items-start gap-2">
                <CorrectMark
                  type={question.type}
                  checked={option.isCorrect}
                  label={t("markCorrect", { n: optionIndex + 1 })}
                  disabled={disabled}
                  onToggle={() => onChange(withCorrectToggled(question, option.key))}
                />
                <Input
                  id={quizFieldId.option(question.key, option.key)}
                  dir="auto"
                  value={option.text}
                  disabled={disabled}
                  placeholder={t("optionPlaceholder", { n: optionIndex + 1 })}
                  aria-label={t("optionText", { n: optionIndex + 1 })}
                  aria-invalid={Boolean(message)}
                  className="h-9"
                  onChange={(e) => setOption(option.key, e.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  disabled={disabled || question.options.length <= QUIZ_LIMITS.optionsMin}
                  onClick={() => removeOption(option.key)}
                  aria-label={t("removeOption", { n: optionIndex + 1 })}
                  title={t("removeOption", { n: optionIndex + 1 })}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
              {message && <p className="ps-7 text-[11px] text-destructive">{message}</p>}
            </div>
          );
        })}

        {errors?.correct && (
          <p role="alert" className="text-[11px] font-medium text-destructive">
            {t(errors.correct === "none" ? "errors.noCorrect" : "errors.manyCorrect")}
          </p>
        )}
        {errors?.options && (
          <p role="alert" className="text-[11px] font-medium text-destructive">
            {errors.options === "tooFew"
              ? t("errors.tooFewOptions", { min: QUIZ_LIMITS.optionsMin })
              : t("errors.tooManyOptions", { max: QUIZ_LIMITS.optionsMax })}
          </p>
        )}

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          disabled={disabled || question.options.length >= QUIZ_LIMITS.optionsMax}
          onClick={() => onChange({ ...question, options: [...question.options, blankOption(false)] })}
        >
          <Plus className="me-1 h-3.5 w-3.5" />
          {t("addOption")}
        </Button>
      </div>
    </section>
  );
}
