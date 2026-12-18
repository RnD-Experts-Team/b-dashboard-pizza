"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Loader2, Lock, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/toolbox-tickets/admin/confirm-dialog";
import { DialogShell, Field, FormError } from "@/components/workbooks/dialog-shell";
import { coursesService } from "@/lib/api/services/courses.service";
import { parseCourseError } from "@/lib/courses/errors";
import { moveItem } from "@/lib/courses/reorder";
import {
  QUIZ_LIMITS,
  addQuizPayload,
  blankQuestion,
  blankQuizDraft,
  draftFromLesson,
  draftSignature,
  duplicateQuestion,
  isEmptyUpdate,
  quizFieldId,
  totalPoints,
  updateQuizPayload,
  validateQuiz,
  type QuizDraft,
} from "@/lib/courses/quiz-draft";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import type { BuilderLesson, QuestionType } from "@/types/courses.types";
import { QuizQuestionCard } from "./quiz-question-card";

interface QuizLessonDialogProps {
  open: boolean;
  onClose: () => void;
  courseId: number;
  /** Set to EDIT this quiz lesson; leave out to add a new one. */
  lesson?: BuilderLesson | null;
  onSaved: () => void;
}

/**
 * Builds or edits a quiz lesson. The body only exists while the dialog is open,
 * so it starts from the saved lesson (or a blank quiz) every time.
 */
export function QuizLessonDialog({ open, ...rest }: QuizLessonDialogProps) {
  if (!open) return null;
  return <QuizLessonDialogBody {...rest} />;
}

function scrollToField(id: string | null) {
  if (!id) return;
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.focus({ preventScroll: true });
}

function QuizLessonDialogBody({ onClose, courseId, lesson, onSaved }: Omit<QuizLessonDialogProps, "open">) {
  const t = useTranslations("courses.builder.quiz");
  const errorText = useCourseErrorText();
  const editing = Boolean(lesson);
  /** Someone took the quiz: its questions are frozen, the rest can still change. */
  const questionsLocked = Boolean(lesson?.has_attempts);

  const initial = useMemo<QuizDraft>(() => (lesson ? draftFromLesson(lesson) : blankQuizDraft()), [lesson]);
  const initialSignature = useRef(draftSignature(initial));
  const [draft, setDraft] = useState<QuizDraft>(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [serverIssue, setServerIssue] = useState<{ key: string; text: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [focusKey, setFocusKey] = useState<string | null>(null);

  const validation = useMemo(() => validateQuiz(draft, { questionsLocked }), [draft, questionsLocked]);
  const dirty = draftSignature(draft) !== initialSignature.current;
  const points = totalPoints(draft);
  const errors = showErrors ? validation.errors : null;

  // A question just added: bring it into view and put the cursor in its text.
  useEffect(() => {
    if (!focusKey) return;
    const id = window.setTimeout(() => {
      scrollToField(quizFieldId.questionText(focusKey));
      setFocusKey(null);
    }, 50);
    return () => window.clearTimeout(id);
  }, [focusKey]);

  const patch = (next: Partial<QuizDraft>) => {
    setDraft((d) => ({ ...d, ...next }));
    setServerIssue(null);
  };

  const addQuestion = (type: QuestionType) => {
    if (draft.questions.length >= QUIZ_LIMITS.questionsMax) return;
    const q = blankQuestion(type);
    patch({ questions: [...draft.questions, q] });
    setFocusKey(q.key);
  };

  const requestClose = () => {
    if (busy) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const submit = async () => {
    if (busy) return;
    setFormError(null);
    setServerIssue(null);
    setShowErrors(true);
    if (!validation.valid) {
      scrollToField(validation.firstTarget);
      return;
    }

    setBusy(true);
    try {
      if (lesson) {
        const payload = updateQuizPayload(lesson, draft, { questionsLocked });
        if (!isEmptyUpdate(payload)) await coursesService.updateLesson(courseId, lesson.id, payload);
      } else {
        await coursesService.addLesson(courseId, addQuizPayload(draft));
      }
      toast.success(t(editing ? "saved" : "added"));
      onSaved();
      onClose();
    } catch (e) {
      const err = parseCourseError(e);
      if (err.code === "QUIZ_INVALID" && err.questionIndex !== null) {
        const target = draft.questions[err.questionIndex];
        if (target) {
          setServerIssue({ key: target.key, text: errorText(err) });
          scrollToField(quizFieldId.question(target.key));
        } else {
          setFormError(errorText(err));
        }
      } else if (err.code === "VALIDATION" && err.fieldErrors.title) {
        setFormError(err.fieldErrors.title);
        scrollToField(quizFieldId.title);
      } else {
        setFormError(errorText(err));
      }
      // The lesson changed under us (someone attempted it, the course was archived): show the truth.
      if (err.code === "QUIZ_LOCKED" || err.code === "COURSE_ARCHIVED") onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(next) => !next && requestClose()}>
        <DialogShell
          size="lg"
          title={t(editing ? "editTitle" : "addTitle")}
          description={t("description")}
          busy={busy}
          footer={
            <>
              <span className="me-auto hidden text-xs text-muted-foreground tabular-nums sm:inline">
                {t("summary", { count: draft.questions.length, points })}
              </span>
              <Button type="button" variant="outline" disabled={busy} onClick={requestClose}>
                {t("cancel")}
              </Button>
              <Button type="button" disabled={busy || (editing && !dirty)} onClick={() => void submit()}>
                {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
                {t(editing ? "save" : "add")}
              </Button>
            </>
          }
        >
          <div className="space-y-5">
            <FormError message={formError} />

            {errors && !validation.valid && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
              >
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                  {t("fixCount", { count: validation.count })}
                </span>
                <Button type="button" variant="outline" size="sm" className="h-7" onClick={() => scrollToField(validation.firstTarget)}>
                  {t("goToFirst")}
                </Button>
              </div>
            )}

            <section className="space-y-4" aria-label={t("lessonSection")}>
              <Field
                label={t("fieldTitle")}
                htmlFor={quizFieldId.title}
                required
                error={
                  errors?.title
                    ? errors.title === "required"
                      ? t("errors.titleRequired")
                      : t("errors.titleTooLong", { max: QUIZ_LIMITS.titleMax })
                    : null
                }
              >
                <Input
                  id={quizFieldId.title}
                  dir="auto"
                  value={draft.title}
                  maxLength={QUIZ_LIMITS.titleMax + 50}
                  disabled={busy}
                  placeholder={t("titlePlaceholder")}
                  aria-invalid={Boolean(errors?.title)}
                  onChange={(e) => patch({ title: e.target.value })}
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label={t("passMark")}
                  htmlFor={quizFieldId.pass}
                  hint={t("passMarkHint")}
                  error={errors?.passPercent ? t("errors.passInvalid", { min: QUIZ_LIMITS.passMin, max: QUIZ_LIMITS.passMax }) : null}
                >
                  <div className="relative">
                    <Input
                      id={quizFieldId.pass}
                      inputMode="numeric"
                      value={draft.passPercent}
                      disabled={busy}
                      className="pe-8 tabular-nums"
                      aria-invalid={Boolean(errors?.passPercent)}
                      onChange={(e) => patch({ passPercent: e.target.value.replace(/[^\d]/g, "").slice(0, 3) })}
                    />
                    <span aria-hidden className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs text-muted-foreground">
                      %
                    </span>
                  </div>
                </Field>
                <Field
                  label={t("maxAttempts")}
                  htmlFor={quizFieldId.attempts}
                  hint={t("maxAttemptsHint")}
                  error={errors?.maxAttempts ? t("errors.attemptsInvalid", { min: QUIZ_LIMITS.attemptsMin, max: QUIZ_LIMITS.attemptsMax }) : null}
                >
                  <Input
                    id={quizFieldId.attempts}
                    inputMode="numeric"
                    value={draft.maxAttempts}
                    disabled={busy}
                    className="tabular-nums"
                    aria-invalid={Boolean(errors?.maxAttempts)}
                    onChange={(e) => patch({ maxAttempts: e.target.value.replace(/[^\d]/g, "").slice(0, 2) })}
                  />
                </Field>
              </div>

              <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t("requiredLabel")}</p>
                  <p className="text-xs text-muted-foreground">{t("requiredHint")}</p>
                </div>
                <Switch
                  checked={draft.isRequired}
                  onCheckedChange={(isRequired) => patch({ isRequired })}
                  disabled={busy}
                  aria-label={t("requiredLabel")}
                />
              </div>
            </section>

            <section className="space-y-3" aria-label={t("questionsSection")}>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 className="font-heading text-sm font-semibold">{t("questionsHeading")}</h3>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {t("summary", { count: draft.questions.length, points })}
                  </p>
                </div>
              </div>

              <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{t("scoring")}</p>

              {questionsLocked ? (
                <>
                  <p className="flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    {t("locked")}
                  </p>
                  <ReadOnlyQuestions draft={draft} />
                </>
              ) : (
                <>
                  {errors?.questions && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {errors.questions === "none"
                        ? t("errors.noQuestions")
                        : t("errors.tooManyQuestions", { max: QUIZ_LIMITS.questionsMax })}
                    </p>
                  )}
                  <div className="space-y-3">
                    {draft.questions.map((question, index) => (
                      <QuizQuestionCard
                        key={question.key}
                        question={question}
                        index={index}
                        total={draft.questions.length}
                        errors={errors?.byQuestion[question.key]}
                        serverMessage={serverIssue?.key === question.key ? serverIssue.text : null}
                        disabled={busy}
                        onChange={(next) => patch({ questions: draft.questions.map((q) => (q.key === question.key ? next : q)) })}
                        onMove={(direction) => patch({ questions: moveItem(draft.questions, index, index + direction) })}
                        onDuplicate={() => {
                          const copy = duplicateQuestion(question);
                          patch({ questions: [...draft.questions.slice(0, index + 1), copy, ...draft.questions.slice(index + 1)] });
                          setFocusKey(copy.key);
                        }}
                        onRemove={() => patch({ questions: draft.questions.filter((q) => q.key !== question.key) })}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" className="border-dashed" disabled={busy || draft.questions.length >= QUIZ_LIMITS.questionsMax} onClick={() => addQuestion("single")}>
                      <Plus className="me-1.5 h-3.5 w-3.5" />
                      {t("addSingle")}
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="border-dashed" disabled={busy || draft.questions.length >= QUIZ_LIMITS.questionsMax} onClick={() => addQuestion("multiple")}>
                      <Plus className="me-1.5 h-3.5 w-3.5" />
                      {t("addMultiple")}
                    </Button>
                  </div>
                </>
              )}
            </section>
          </div>
        </DialogShell>
      </Dialog>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title={t("discard.title")}
        description={t("discard.description")}
        confirmLabel={t("discard.confirm")}
        destructive
        onConfirm={async () => onClose()}
      />
    </>
  );
}

/** The frozen questions, for a quiz someone has already attempted. */
function ReadOnlyQuestions({ draft }: { draft: QuizDraft }) {
  const t = useTranslations("courses.builder.quiz");
  return (
    <ol className="space-y-2">
      {draft.questions.map((q, index) => (
        <li key={q.key} className="rounded-lg border bg-card p-3 text-sm">
          <p className="font-medium break-words">
            <span className="me-2 text-muted-foreground tabular-nums">{index + 1}.</span>
            {q.text}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {t(q.type === "single" ? "typeSingle" : "typeMultiple")} · {t("pointsCount", { count: Number(q.points) || 0 })}
          </p>
          <ul className="mt-2 space-y-1">
            {q.options.map((o) => (
              <li key={o.key} className="flex items-start gap-2 text-xs">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                  {o.isCorrect && <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-label={t("correctAnswer")} />}
                </span>
                <span className="break-words">{o.text}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
