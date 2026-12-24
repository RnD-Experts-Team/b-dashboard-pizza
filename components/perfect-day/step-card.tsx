"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuthStore } from "@/lib/auth/auth.store";
import { isValueValid, itemsValid } from "@/lib/perfect-day/draft";
import { IMAGE_PROOF_TYPES } from "@/lib/perfect-day/constants";
import { ACTION_ICON } from "@/lib/perfect-day/icons";
import { shortName } from "@/lib/perfect-day/row-facts";
import { stepNeeds, stepState } from "@/lib/perfect-day/readiness";
import { summarizeStep } from "@/lib/perfect-day/step-summary";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { AnswerSummary } from "@/lib/perfect-day/step-summary";
import type { CameraTile, MissingItem, Step, StepSaveInput, StepSaveResponse } from "@/types/perfect-day.types";
import { AnswerField, type EmployeeList } from "./answer-field";
import { useShiftText } from "./fields/pick-fields";
import { TargetReadout } from "./fields/target-readout";
import { HelpItems } from "./help-items";
import { AttachmentField, ProofField } from "./proof-field";
import { ScreensProofField } from "./screens-proof-field";
import { useStepAutosave, type SaveStatus } from "./use-step-autosave";
import { OverflowText } from "./overflow-text";
import { TONES } from "@/lib/perfect-day/palette";

/** Decimals a money amount shows when it has cents: "$12.50". */
const CENT_DIGITS = 2;
/** The most decimals a plain number keeps: "0.1234". */
const MAX_PLAIN_DECIMALS = 4;

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const moneyCents = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: CENT_DIGITS,
  maximumFractionDigits: CENT_DIGITS,
});
const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: MAX_PLAIN_DECIMALS });

/** One reader per answer kind: the words a saved answer of that kind reads as. */
type AnswerReaders = { [K in AnswerSummary["kind"]]: (answer: AnswerSummary & { kind: K }) => string };

/** The one line a saved step reads as: "$1,240", "Yes · 2 photos", "Confirmed". */
export function useSummaryText(step: Step, employees: EmployeeList): string {
  const t = useTranslations("perfectDay.step");
  const tAnswer = useTranslations("perfectDay.answer");
  const locale = useLocale();
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const shiftText = useShiftText(step);
  const summary = summarizeStep(step);
  const dateText = (iso: string): string => new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" }).format(new Date(`${iso}T12:00:00`));
  const storeText = (store: string): string => overviewStores?.find((o) => o.storeId === store)?.name ?? store;
  if (!summary) return "";
  const { answer, proofs } = summary;
  const readers: AnswerReaders = {
    boolean: (a) => (a.yes ? tAnswer("yes") : tAnswer("no")),
    money: (a) => (Number.isInteger(a.value) ? money.format(a.value) : moneyCents.format(a.value)),
    number: (a) => plain.format(a.value),
    rating: (a) => tAnswer("rating.summary", { value: a.value }),
    text: (a) => a.text,
    choice: (a) => a.label,
    employee: (a) => (a.id === null ? a.name : (employees.options.find((o) => o.value === a.id)?.label ?? "")),
    date: (a) => dateText(a.date),
    store: (a) => storeText(a.store),
    shift: (a) => shiftText(a.assignmentId),
    items: (a) =>
      [
        a.percent !== null ? t("items.percent", { percent: Math.round(a.percent) }) : null,
        a.targetMissing ? t("items.targetMissing") : null,
        a.percent === null && !a.targetMissing ? t("items.rows", { count: a.rows }) : null,
        a.flagged > 0 ? t("items.flagged", { count: a.flagged }) : null,
      ]
        .filter(Boolean)
        .join(" · "),
    confirmed: () => tAnswer("confirmed"),
  };
  const answerText = answer ? (readers[answer.kind] as (a: AnswerSummary) => string)(answer) : "";
  // The keys are step.photos / step.videos / step.files (plural ICU), one per unit.
  const proofText = proofs ? t(`${proofs.unit}s`, { count: proofs.count }) : "";
  return [answerText, proofText].filter(Boolean).join(" · ");
}

/** The classes of a step's number mark, by what the step is: done, needing attention, the open one or plain. */
const MARK_CLASS = {
  done: `${TONES.done.frame} ${TONES.done.tag}`,
  alert: "border-destructive text-destructive",
  current: "border-foreground bg-foreground text-background",
  plain: "border-border text-muted-foreground",
} as const;
/** Which look wins when several apply: the first. */
const MARK_PRIORITY = ["done", "alert", "current"] as const;

export function StepMark({ index, done, alert, current }: { index: number; done: boolean; alert: boolean; current: boolean }) {
  const look = MARK_PRIORITY.find((key) => ({ done, alert, current })[key]) ?? "plain";
  return (
    <span
      aria-hidden="true"
      className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-medium tabular-nums", MARK_CLASS[look])}
    >
      {done ? <Check className="size-3.5" /> : index + 1}
    </span>
  );
}

const HelpIcon = ACTION_ICON.help;
const HistoryIcon = ACTION_ICON.stepHistory;

/** Whether a text field of this card has the focus: the person is still typing. */
const isTypingIn = (root: HTMLElement | null): boolean => {
  const active = document.activeElement;
  if (!root || !active || !root.contains(active)) return false;
  return active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && active.type !== "file");
};

interface StepCardProps {
  step: Step;
  index: number;
  /** Done, skipped, missed, cancelled or not open yet: shown, not editable. */
  readOnly: boolean;
  /** The task opened this step. A step with an error is open whatever this says. */
  open: boolean;
  onToggle: () => void;
  /** Another step is the open one: with room for the list of steps beside it, this card steps aside. */
  aside?: boolean;
  /** To the step before and after this one, when there is one. */
  onBack?: () => void;
  onNext?: () => void;
  /** What the server said this step still needs, after a refused "Done". */
  refused: MissingItem["needs"] | null;
  employees: EmployeeList;
  /** Who the task is about: a rating step names them ("How was Sam's shift?" is written generically in setup). */
  subjectName?: string | null;
  onSave: (stepId: number, input: StepSaveInput) => Promise<StepSaveResponse>;
  /** This card's save made the step complete: the task moves on to the next one. */
  onStepComplete: (stepId: number, steps: Step[]) => void;
  /** Lets the task send a typed edit before it asks the server for "Done". */
  registerFlush: (stepId: number, flush: (() => void) | null) => void;
  /** Opens a follow-up task the save created. */
  onOpenTask: (id: number) => void;
  /** Opens this step's history ("Changed 2×"). */
  onShowHistory: () => void;
}

/**
 * One step of a checklist. Collapsed it is a single line (mark, title, what was
 * saved, who and when); open it holds the tip, help, answer, proof and note.
 * There is no save button: see useStepAutosave.
 */
export function StepCard({
  step,
  index,
  readOnly,
  open,
  onToggle,
  aside = false,
  onBack,
  onNext,
  refused,
  employees,
  subjectName,
  onSave,
  onStepComplete,
  registerFlush,
  onOpenTask,
  onShowHistory,
}: StepCardProps) {
  const t = useTranslations("perfectDay.step");
  const tProof = useTranslations("perfectDay.proof");
  const tHistory = useTranslations("perfectDay.stepHistory");
  const tDetail = useTranslations("perfectDay.detail");
  const liRef = useRef<HTMLLIElement>(null);
  /** The save finished the step while the person was still in a text field. */
  const advanceLater = useRef<Step[] | null>(null);
  const [noteOpen, setNoteOpen] = useState(
    () => !!step.result?.note || step.result?.check_passed === false || (step.result?.attachments.length ?? 0) > 0,
  );

  const { draft, status, error, noteReason, patch, flush, confirm, retry, saving } = useStepAutosave({
    step,
    onSave,
    onSaved: (res, completed) => {
      if (res.follow_up_id) {
        const followUp = res.follow_up_id;
        toast.success(t("followUpCreated"), { action: { label: t("open"), onClick: () => onOpenTask(followUp) } });
      }
      // More than one employee can be picked: the person moves on with Next step.
      if (!completed || step.item_source === "employees") return;
      const steps = res.task.steps ?? [];
      if (isTypingIn(liRef.current)) advanceLater.current = steps;
      else onStepComplete(step.id, steps);
    },
  });

  useEffect(() => {
    registerFlush(step.id, flush);
    return () => registerFlush(step.id, null);
  }, [registerFlush, step.id, flush]);

  const result = step.result;
  const saved = result !== null;
  const state = stepState(step);
  const needsNow = stepNeeds(step);
  const stillRefused = refused ? refused.filter((need) => needsNow.includes(need)) : [];
  const refusedText = stillRefused.length
    ? stillRefused.map((need) => t(`needs.${need === "proof" && step.proof_type.startsWith("camera") ? "screenshot" : need}`)).join(" · ")
    : null;
  const failedCheck = result?.check_passed === false;
  const showNote = noteOpen || noteReason !== null || needsNow.includes("note") || (readOnly && !!result?.note);
  const hasError = status === "error" || noteReason !== null || refusedText !== null;
  const expanded = open || hasError;
  const summary = useSummaryText(step, employees);

  // The tile only suggests where the screenshot comes from; an attached image counts the same.
  // A step with its own tip already says what to capture; the hint would only repeat it.
  const hintFor = (tile: CameraTile) => (tile === "any" || tile === "all" ? tProof("hintAny") : tProof("hintTile", { tile: tProof(`tiles.${tile}`) }));
  const wantsHint = !readOnly && !step.tip?.trim() && IMAGE_PROOF_TYPES.includes(step.proof_type);
  const imageHint = wantsHint && step.camera_tile ? hintFor(step.camera_tile) : null;

  const who = result?.user?.name ?? "";
  const when = result ? clockTime(result.updated_at) : "";

  const headers: Record<SaveStatus, ReactNode> = {
    saving: (
      <span className="flex items-center gap-1 text-muted-foreground">
        <Loader2 className="size-3 animate-spin" aria-hidden="true" />
        {t("saving")}
      </span>
    ),
    saved: (
      <span className={`flex items-center gap-1 ${TONES.done.text}`}>
        <Check className="size-3" aria-hidden="true" />
        {t("saved")}
      </span>
    ),
    error: (
      <span className="text-destructive">
        {t("couldNotSave")} ·{" "}
        <button type="button" onClick={retry} className="underline underline-offset-2">
          {t("retry")}
        </button>
      </span>
    ),
    idle: result ? (
      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
        {result.check_passed === true && (
          <span className={`inline-flex items-center gap-0.5 ${TONES.done.text}`}>
            <Check className="size-3" aria-hidden="true" />
            {tDetail("matches")}
          </span>
        )}
        <OverflowText className="max-w-44 truncate tabular-nums" fullText={who ? `${who} · ${when}` : undefined}>
          {who ? tDetail("answeredBy", { name: shortName(who), time: when }) : when}
        </OverflowText>
      </span>
    ) : null,
  };
  const header = headers[status];

  return (
    <li
      ref={liRef}
      data-step-id={step.id}
      className={cn(
        "scroll-mb-24 scroll-mt-3 rounded-xl border bg-card",
        expanded ? "border-foreground/25 shadow-sm" : "border-border",
        aside && "@2xl/task:hidden",
      )}
      onBlur={(e) => {
        const pending = advanceLater.current;
        if (!pending || e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        advanceLater.current = null;
        // Focus that moved to another control is the person choosing where to go next.
        if (!e.relatedTarget) onStepComplete(step.id, pending);
      }}
    >
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-4", expanded ? "pb-2 pt-4" : "py-3")}>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggle}
          className="-my-1 flex min-w-0 flex-1 gap-3 rounded-md py-1 text-start hover:text-foreground"
        >
          <StepMark index={index} done={state === "done"} alert={hasError} current={expanded} />
          {/* The whole title, over what was answered: nothing is cut, and the answers line up down the list. */}
          <span className="min-w-0 flex-1 pt-0.5">
            <span className={cn("block break-words leading-snug", expanded ? "text-sm font-semibold" : "text-[13px]", !expanded && state === "done" && "text-muted-foreground")}>
              {step.title}
            </span>
            {!expanded && summary && <span className="mt-0.5 block break-words text-xs font-medium tabular-nums">{summary}</span>}
          </span>
        </button>
        <div role="status" className="flex shrink-0 items-center text-[11px]">
          {header}
        </div>
      </div>

      {step.changes > 0 && (
        <div className="pb-3 pe-4 ps-[3.25rem]">
          <button
            type="button"
            onClick={onShowHistory}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            <HistoryIcon className="size-3" aria-hidden="true" />
            {tHistory("changed", { n: step.changes })}
          </button>
        </div>
      )}

      {expanded && (
        <div className="space-y-4 px-4 pb-4 pt-1">
          {step.tip && (
            <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              <HelpIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>{step.tip}</span>
            </p>
          )}
          {imageHint && <p className="text-xs leading-relaxed text-muted-foreground">{imageHint}</p>}

          <HelpItems items={step.help} />

          {!readOnly || saved ? (
            <div className="space-y-4">
              <AnswerField
                step={step}
                draft={draft}
                onChange={patch}
                onCommit={flush}
                onConfirm={confirm}
                saved={saved}
                employees={employees}
                subjectName={subjectName}
                invalid={!isValueValid(step, draft.value) || !itemsValid(draft.items)}
                disabled={readOnly}
              />
              <TargetReadout step={step} />
              {(step.screens ?? []).length > 0 ? (
                <ScreensProofField step={step} draft={draft} onChange={patch} savedProofs={result?.proofs ?? []} disabled={readOnly} locked={saving} />
              ) : (
                <ProofField step={step} draft={draft} onChange={patch} savedProofs={result?.proofs ?? []} disabled={readOnly} locked={saving} />
              )}
            </div>
          ) : null}

          {failedCheck && noteReason === null && !needsNow.includes("note") && (
            <p className="text-[11px] text-muted-foreground">{t("checkFailed")}</p>
          )}

          {showNote && (
            <div className="space-y-1">
              {(noteReason !== null || (failedCheck && needsNow.includes("note") && !refusedText)) && (
                <p role="alert" className="text-[11px] text-destructive">
                  {noteReason || t("noteRequired")}
                </p>
              )}
              {(!readOnly || draft.note) && (
                <Textarea
                  value={draft.note}
                  onChange={(e) => patch({ note: e.target.value })}
                  onBlur={flush}
                  placeholder={t("notePlaceholder")}
                  aria-label={t("note")}
                  disabled={readOnly}
                  rows={2}
                  className="min-h-0 text-sm"
                />
              )}
              <AttachmentField draft={draft} onChange={patch} saved={result?.attachments ?? []} disabled={readOnly} locked={saving} />
            </div>
          )}

          {refusedText && (
            <p role="alert" className="text-[11px] text-destructive">
              {refusedText}
            </p>
          )}
          {status === "error" && (
            <p role="alert" className="text-[11px] text-destructive">
              {error || t("saveFailed")}
            </p>
          )}

          {!readOnly && (
            <div className="flex items-center gap-2 border-t border-border/60 pt-3">
              {!showNote && (
                <button
                  type="button"
                  onClick={() => setNoteOpen(true)}
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  {t("addNote")}
                </button>
              )}
              <span className="flex-1" />
              {onBack && (
                <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground" onClick={onBack}>
                  <ArrowLeft className="size-3.5 rtl:rotate-180" aria-hidden="true" />
                  {t("back")}
                </Button>
              )}
              {onNext && (
                <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-3 text-xs" onClick={onNext}>
                  {t("next")}
                  <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden="true" />
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
