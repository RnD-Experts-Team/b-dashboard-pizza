"use client";

import { useId } from "react";
import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { formatPoints, verdictOf } from "@/lib/courses/quiz-answers";
import type { LearnerQuizQuestion } from "@/types/courses.types";

/**
 * One question. Three looks, one component:
 *  - answering   : radios (single) or checkboxes (multiple), nothing revealed;
 *  - result      : the learner's picks, locked, with the points the server gave;
 *  - + `correct` : the right options marked — only passed in once the server has
 *                  revealed them (passed, or no attempts left). Never worked out here.
 *
 * Colour stays low: green only for a right answer, red only for a wrong pick.
 */
export function QuizQuestion({
  number,
  question,
  picked,
  onPick,
  disabled,
  earned,
  showResult,
  correct,
}: {
  number: number;
  question: LearnerQuizQuestion;
  picked: number[];
  /** An option was clicked; the parent decides what that means (replace or toggle). */
  onPick?: (optionId: number) => void;
  disabled?: boolean;
  /** Points the server gave this question; the verdict chip shows only when given. */
  earned?: number;
  /** Lock the options and mark the right ones (when `correct` is given). */
  showResult?: boolean;
  /** Right option ids, when the server revealed them. */
  correct?: number[] | null;
}) {
  const t = useTranslations("courses.quiz");
  const groupId = useId();
  const isSingle = question.type === "single";
  const verdict = earned !== undefined ? verdictOf(earned, question.points) : null;

  return (
    <fieldset
      className="min-w-0 space-y-3 rounded-xl border bg-card p-4"
      aria-describedby={`${groupId}-hint`}
      disabled={disabled && !showResult}
    >
      <legend className="sr-only">{t("questionN", { n: number })}</legend>
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="mt-0.5 flex h-6 min-w-6 items-center justify-center rounded-md bg-muted px-1.5 text-xs font-semibold tabular-nums"
        >
          {number}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p dir="auto" className="whitespace-pre-wrap break-words text-sm font-medium">
            {question.text}
          </p>
          <p id={`${groupId}-hint`} className="text-xs text-muted-foreground">
            {isSingle ? t("pickOne") : t("pickAll")} · {t("points", { count: question.points })}
          </p>
        </div>
        {verdict && (
          <span
            className={cn(
              "shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums",
              verdict === "right" &&
                "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
              verdict === "wrong" && "border-destructive/30 bg-destructive/10 text-destructive",
              verdict === "partial" && "text-muted-foreground",
            )}
          >
            {t(`verdict.${verdict}`, {
              earned: formatPoints(earned ?? 0),
              max: formatPoints(question.points),
            })}
          </span>
        )}
      </div>

      <ul className="space-y-1.5">
        {question.options.map((option) => {
          const isPicked = picked.includes(option.id);
          const isRight = correct ? correct.includes(option.id) : false;
          const wrongPick = showResult && correct ? isPicked && !isRight : false;
          return (
            <li key={option.id}>
              <label
                className={cn(
                  "flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors",
                  !showResult && !disabled && "cursor-pointer hover:bg-muted/50",
                  !showResult && isPicked && "border-primary/50 bg-muted/60",
                  showResult && isRight && "border-emerald-500/40 bg-emerald-500/10",
                  wrongPick && "border-destructive/40 bg-destructive/10",
                  "has-focus-visible:ring-2 has-focus-visible:ring-ring/50",
                )}
              >
                <input
                  type={isSingle ? "radio" : "checkbox"}
                  name={`${groupId}-q${question.id}`}
                  className="peer sr-only"
                  checked={isPicked}
                  disabled={disabled || showResult}
                  onChange={() => onPick?.(option.id)}
                />
                <Indicator single={isSingle} on={isPicked} locked={Boolean(showResult)} />
                <span dir="auto" className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                  {option.text}
                </span>
                {/* Review marks: what the person picked AND what was right, in words
                    (never colour alone). Right + picked says both on one label. */}
                {showResult && correct && isRight && (
                  <span className="flex shrink-0 items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                    <Check className="h-3.5 w-3.5" aria-hidden />
                    {isPicked ? t("yourAnswerRight") : t("rightAnswer")}
                  </span>
                )}
                {wrongPick && (
                  <span className="flex shrink-0 items-center gap-1 text-xs text-destructive">
                    <X className="h-3.5 w-3.5" aria-hidden />
                    {t("yourAnswer")}
                  </span>
                )}
                {showResult && !correct && isPicked && (
                  <span className="shrink-0 text-xs text-muted-foreground">{t("yourAnswer")}</span>
                )}
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** The round / square mark. Drawn, because the real input is visually hidden. */
function Indicator({ single, on, locked }: { single: boolean; on: boolean; locked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border transition-colors",
        single ? "rounded-full" : "rounded-[4px]",
        on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50 bg-background",
        locked && "opacity-80",
      )}
    >
      {on &&
        (single ? (
          <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />
        ) : (
          <Check className="h-3 w-3" strokeWidth={3} />
        ))}
    </span>
  );
}
