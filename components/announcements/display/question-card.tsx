"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, CircleHelp, Loader2, Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { describeAnnouncementError, type AnnouncementError } from "@/lib/announcements/errors";
import {
  ANSWER_MAX,
  ANSWER_MIN,
  answerCharsMissing,
  answerLength,
  answerProblem,
} from "@/lib/announcements/question-form";
import { useAnnouncementStore } from "@/lib/store/announcement.store";
import type { AnnouncementQuestion } from "@/types/announcement.types";
import { formatFullDateTime, formatRelativeTime } from "../shared/relative-time";

export interface QuestionCardProps {
  /** The post the question belongs to (answers go to `/announcements/:id/question/answer`). */
  announcementId: number;
  question: AnnouncementQuestion;
  /** The composer's / admin's preview: drawn, never sent. */
  preview?: boolean;
  className?: string;
  /**
   * The server refused the answer for good (403). The popup uses it so a
   * question nobody may answer never keeps "Got it" locked.
   */
  onRejected?: () => void;
}

/**
 * The post's ONE question. Always required: until answered it shows a
 * "Required" mark and a box (the send button turns on at 10 characters); once
 * answered it shows the answer, when it was given, and an Edit button. The
 * question the server sends back after each save replaces this one in the
 * store; nothing is merged here.
 */
export function QuestionCard({
  announcementId,
  question,
  preview = false,
  className,
  onRejected,
}: QuestionCardProps) {
  const t = useTranslations("announcements.question");
  const locale = useLocale();
  const tErrors = useTranslations("announcements");
  const uid = useId();
  const answerQuestion = useAnnouncementStore((s) => s.answerQuestion);
  const pending = useAnnouncementStore((s) => !!s.questionPending[announcementId]);

  const saved = question.my_answer;
  const answered = saved !== null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(saved ?? "");
  const [error, setError] = useState<AnnouncementError | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  // Another tab's answer (or a refreshed list) while the box is closed.
  useEffect(() => {
    if (!editing) setDraft(saved ?? "");
  }, [saved, editing]);

  const showBox = !answered || editing;
  const problem = answerProblem(draft);
  const changed = draft.trim() !== (saved ?? "").trim();
  const canSend = !preview && !pending && problem === null && (!answered || changed);
  const length = answerLength(draft);
  const missing = answerCharsMissing(draft);

  const startEdit = () => {
    setError(null);
    setDraft(saved ?? "");
    setEditing(true);
    requestAnimationFrame(() => {
      const box = boxRef.current;
      if (!box) return;
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    });
  };

  const cancelEdit = () => {
    setError(null);
    setDraft(saved ?? "");
    setEditing(false);
  };

  const send = async () => {
    if (!canSend) return;
    setError(null);
    const result = await answerQuestion(announcementId, draft.trim());
    if (result.ok) {
      setEditing(false);
      return;
    }
    setError(result.error);
    if (result.error.kind === "forbidden") onRejected?.();
  };

  const errorText = error
    ? (error.fieldErrors.answer?.[0] ??
      (error.kind === "notFound" ? t("gone") : describeAnnouncementError(error, tErrors)))
    : null;

  return (
    <section
      data-slot="question-card"
      aria-labelledby={`${uid}-q`}
      className={cn("min-w-0 space-y-3 rounded-xl border bg-muted/30 p-3 sm:p-4", className)}
    >
      <div className="flex min-w-0 items-start gap-2">
        <CircleHelp className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <h3
          id={`${uid}-q`}
          className="min-w-0 flex-1 font-heading text-sm font-semibold break-words [overflow-wrap:anywhere]"
        >
          {question.text}
        </h3>
        <span
          className={cn(
            "shrink-0 rounded-full border bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
            question.required ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {question.required ? t("required") : t("optional")}
        </span>
      </div>

      {showBox ? (
        <div className="space-y-2">
          <Textarea
            ref={boxRef}
            id={`${uid}-a`}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void send();
              }
              if (event.key === "Escape" && editing) {
                event.stopPropagation();
                cancelEdit();
              }
            }}
            maxLength={ANSWER_MAX}
            rows={3}
            placeholder={t("placeholder", { min: ANSWER_MIN })}
            aria-label={t("boxLabel")}
            aria-describedby={`${uid}-count`}
            aria-invalid={errorText ? true : undefined}
            disabled={pending}
            readOnly={preview}
            className="max-h-60 min-h-20 resize-y bg-background/70"
          />
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p id={`${uid}-count`} className="min-w-0 text-xs text-muted-foreground tabular-nums">
              {missing > 0
                ? t("counterMore", { count: length, max: ANSWER_MAX, missing })
                : t("counter", { count: length, max: ANSWER_MAX })}
            </p>
            <div className="flex items-center gap-2">
              {editing && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={pending}
                  onClick={cancelEdit}
                >
                  {t("cancel")}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={!canSend}
                onClick={() => void send()}
              >
                {pending && (
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
                )}
                {answered ? t("save") : t("send")}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <Check className="size-3.5" aria-hidden />
            {t("yourAnswer")}
          </p>
          <p className="text-sm break-words whitespace-pre-wrap [overflow-wrap:anywhere]">{saved}</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {question.answered_at && (
              <span title={formatFullDateTime(question.answered_at, locale)}>
                {t("answeredAt", { time: formatRelativeTime(question.answered_at, locale) })}
              </span>
            )}
            {!preview && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={startEdit}
              >
                <Pencil className="size-3" aria-hidden />
                {t("edit")}
              </Button>
            )}
          </p>
        </div>
      )}

      {errorText && (
        <p role="alert" className="text-xs break-words text-destructive">
          {errorText}
        </p>
      )}
    </section>
  );
}
