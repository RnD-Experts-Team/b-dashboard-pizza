"use client";

import { useId, useState } from "react";
import { ArrowDown, ArrowUp, Lock, Plus, Trash2, Vote, X } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POLL_OPTION_MAX,
  POLL_QUESTION_MAX,
  newOptionKey,
  newPollForm,
  type PollArea,
  type PollFormState,
  type PollProblem,
} from "@/lib/announcements/poll-form";

export interface PollFieldsProps {
  poll: PollFormState | null;
  onChange: (poll: PollFormState | null) => void;
  /** Someone already voted: options can't change (the server would 422). */
  optionsLocked: boolean;
  /** The post already had a poll on the server (removing it deletes its votes). */
  existingVotes: number | null;
  /** Live problems, shown once the user tried to save. */
  problems: PollProblem[];
  /** The server's message for the poll (any `poll.*` key). */
  serverError?: string | null;
  disabled?: boolean;
}

/**
 * The poll part of the composer: "Add poll", then the question, 2–10 options
 * (add, remove, move), how many may be picked, who sees results and voters,
 * whether a vote can change, and when it closes. Checks mirror the server's.
 */
export function PollFields({
  poll,
  onChange,
  optionsLocked,
  existingVotes,
  problems,
  serverError,
  disabled = false,
}: PollFieldsProps) {
  const t = useTranslations("announcements.composer.poll");
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const [confirmRemove, setConfirmRemove] = useState(false);

  if (!poll) {
    return (
      <div className="space-y-2">
        <Button
          type="button"
          variant="outline"
          className="w-full gap-2 border-dashed sm:w-auto"
          disabled={disabled}
          onClick={() => onChange(newPollForm())}
        >
          <Vote className="size-4" aria-hidden />
          {t("add")}
        </Button>
        {serverError && (
          <p role="alert" className="text-xs break-words text-destructive">
            {serverError}
          </p>
        )}
      </div>
    );
  }

  const set = (patch: Partial<PollFormState>) => onChange({ ...poll, ...patch });
  const problemOf = (area: PollArea, index?: number) =>
    problems.find((p) => p.area === area && (index === undefined || p.index === index || p.index === undefined));
  const message = (p: PollProblem | undefined) =>
    p ? t(`errors.${p.code}`, { min: POLL_OPTIONS_MIN, max: POLL_OPTIONS_MAX }) : null;

  const questionProblem = message(problemOf("question"));
  const listProblem = message(problems.find((p) => p.area === "options" && p.index === undefined));
  const choicesProblem = message(problemOf("choices"));
  const resultsProblem = message(problemOf("results"));
  const closesProblem = message(problemOf("closes_at"));

  const setOption = (index: number, label: string) =>
    set({ options: poll.options.map((o, i) => (i === index ? { ...o, label } : o)) });
  const removeOption = (index: number) => set({ options: poll.options.filter((_, i) => i !== index) });
  const moveOption = (index: number, delta: -1 | 1) => {
    const next = [...poll.options];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    set({ options: next });
  };
  const addOption = () => {
    if (poll.options.length >= POLL_OPTIONS_MAX) return;
    set({ options: [...poll.options, { key: newOptionKey(), label: "" }] });
    requestAnimationFrame(() =>
      document.getElementById(id(`opt-${poll.options.length}`))?.focus(),
    );
  };

  const removePoll = () => {
    if (existingVotes !== null) setConfirmRemove(true);
    else onChange(null);
  };

  return (
    <div className="min-w-0 space-y-4 rounded-lg border p-3 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Vote className="size-4 shrink-0" aria-hidden />
            {t("title")}
          </p>
          <p className="text-xs text-muted-foreground">{t("hint")}</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 shrink-0 gap-1.5 text-xs text-muted-foreground hover:text-destructive"
          disabled={disabled}
          onClick={removePoll}
        >
          <X className="size-3.5" aria-hidden />
          {t("remove")}
        </Button>
      </div>

      {/* Question */}
      <div className="space-y-1.5">
        <Label htmlFor={id("question")}>{t("question")}</Label>
        <Input
          id={id("question")}
          value={poll.question}
          onChange={(event) => set({ question: event.target.value })}
          maxLength={POLL_QUESTION_MAX}
          placeholder={t("questionPlaceholder")}
          disabled={disabled}
          autoComplete="off"
          aria-invalid={questionProblem ? true : undefined}
          aria-describedby={questionProblem ? id("question-error") : undefined}
        />
        {questionProblem && (
          <p id={id("question-error")} role="alert" className="text-xs text-destructive">
            {questionProblem}
          </p>
        )}
      </div>

      {/* Options */}
      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-1.5 flex w-full items-baseline justify-between gap-2 text-sm font-medium">
          <span>{t("options")}</span>
          <span className="text-xs font-normal tabular-nums text-muted-foreground">
            {t("optionsCount", { count: poll.options.length, max: POLL_OPTIONS_MAX })}
          </span>
        </legend>

        {optionsLocked && (
          <p className="flex items-start gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
            <Lock className="mt-px size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0">{t("optionsLocked")}</span>
          </p>
        )}

        <ol className="space-y-2">
          {poll.options.map((option, index) => {
            const problem = problems.find((p) => p.area === "options" && p.index === index);
            const text = message(problem);
            return (
              <li key={option.key} className="space-y-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                    {index + 1}
                  </span>
                  <Input
                    id={id(`opt-${index}`)}
                    value={option.label}
                    onChange={(event) => setOption(index, event.target.value)}
                    maxLength={POLL_OPTION_MAX}
                    placeholder={t("optionPlaceholder", { n: index + 1 })}
                    disabled={disabled || optionsLocked}
                    autoComplete="off"
                    aria-label={t("optionLabel", { n: index + 1 })}
                    aria-invalid={text ? true : undefined}
                    className="min-w-0 flex-1"
                  />
                  {!optionsLocked && (
                    <div className="flex shrink-0 items-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="hidden text-muted-foreground sm:inline-flex"
                        disabled={disabled || index === 0}
                        onClick={() => moveOption(index, -1)}
                        aria-label={t("moveUp", { n: index + 1 })}
                      >
                        <ArrowUp aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="hidden text-muted-foreground sm:inline-flex"
                        disabled={disabled || index === poll.options.length - 1}
                        onClick={() => moveOption(index, 1)}
                        aria-label={t("moveDown", { n: index + 1 })}
                      >
                        <ArrowDown aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-destructive"
                        disabled={disabled || poll.options.length <= POLL_OPTIONS_MIN}
                        onClick={() => removeOption(index)}
                        aria-label={t("removeOption", { n: index + 1 })}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  )}
                </div>
                {text && (
                  <p role="alert" className="ps-6.5 text-xs text-destructive">
                    {text}
                  </p>
                )}
              </li>
            );
          })}
        </ol>

        {!optionsLocked && poll.options.length < POLL_OPTIONS_MAX && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={disabled}
            onClick={addOption}
          >
            <Plus className="size-3.5" aria-hidden />
            {t("addOption")}
          </Button>
        )}
        {listProblem && (
          <p role="alert" className="text-xs text-destructive">
            {listProblem}
          </p>
        )}
      </fieldset>

      <div className="border-t" />

      {/* How many may be picked */}
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t("choices")}</p>
        <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
          <div className="min-w-0 space-y-1">
            <Label htmlFor={id("min")} className="text-xs text-muted-foreground">
              {t("min")}
            </Label>
            <Input
              id={id("min")}
              type="number"
              inputMode="numeric"
              min={1}
              max={POLL_OPTIONS_MAX}
              value={poll.minChoices}
              onChange={(event) => set({ minChoices: event.target.value })}
              disabled={disabled}
              aria-invalid={choicesProblem ? true : undefined}
            />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor={id("max")} className="text-xs text-muted-foreground">
              {t("max")}
            </Label>
            <Input
              id={id("max")}
              type="number"
              inputMode="numeric"
              min={1}
              max={POLL_OPTIONS_MAX}
              value={poll.maxChoices}
              placeholder={t("noLimit")}
              onChange={(event) => set({ maxChoices: event.target.value })}
              disabled={disabled}
              aria-invalid={choicesProblem ? true : undefined}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("choicesHint")}</p>
        {choicesProblem && (
          <p role="alert" className="text-xs text-destructive">
            {choicesProblem}
          </p>
        )}
      </div>

      <div className="border-t" />

      {/* Who sees what */}
      <div className="space-y-4">
        <PollSwitch
          id={id("results")}
          label={t("showResults")}
          hint={t("showResultsHint")}
          checked={poll.showResults}
          onCheckedChange={(checked) =>
            set({ showResults: checked, ...(checked ? {} : { showResultsBeforeVote: false }) })
          }
          disabled={disabled}
        />
        <PollSwitch
          id={id("before")}
          label={t("beforeVote")}
          hint={poll.showResults ? t("beforeVoteHint") : t("beforeVoteDisabled")}
          checked={poll.showResults && poll.showResultsBeforeVote}
          onCheckedChange={(checked) => set({ showResultsBeforeVote: checked })}
          disabled={disabled || !poll.showResults}
          nested
        />
        {resultsProblem && (
          <p role="alert" className="text-xs text-destructive">
            {resultsProblem}
          </p>
        )}
        <PollSwitch
          id={id("voters")}
          label={t("showVoters")}
          hint={t("showVotersHint")}
          checked={poll.showVoters}
          onCheckedChange={(checked) => set({ showVoters: checked })}
          disabled={disabled}
        />
        <PollSwitch
          id={id("change")}
          label={t("allowChange")}
          hint={t("allowChangeHint")}
          checked={poll.allowVoteChange}
          onCheckedChange={(checked) => set({ allowVoteChange: checked })}
          disabled={disabled}
        />
      </div>

      <div className="border-t" />

      {/* When it closes */}
      <div className="space-y-2">
        <PollSwitch
          id={id("never")}
          label={t("neverCloses")}
          hint={t("neverClosesHint")}
          checked={poll.closesAt === ""}
          onCheckedChange={(checked) => {
            if (checked) {
              set({ closesAt: "" });
              return;
            }
            // A week from now, as a starting point to edit.
            const d = new Date(Date.now() + 7 * 86_400_000);
            const pad = (n: number) => String(n).padStart(2, "0");
            set({
              closesAt: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`,
            });
          }}
          disabled={disabled}
        />
        {poll.closesAt !== "" && (
          <div className="space-y-1.5">
            <Label htmlFor={id("closes")} className="text-xs text-muted-foreground">
              {t("closesAt")}
            </Label>
            <Input
              id={id("closes")}
              type="datetime-local"
              value={poll.closesAt}
              onChange={(event) => set({ closesAt: event.target.value })}
              disabled={disabled}
              aria-invalid={closesProblem ? true : undefined}
              className="sm:max-w-64"
            />
          </div>
        )}
        {closesProblem && (
          <p role="alert" className="text-xs text-destructive">
            {closesProblem}
          </p>
        )}
      </div>

      {serverError && (
        <p role="alert" className="text-xs break-words text-destructive">
          {serverError}
        </p>
      )}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("removeConfirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {existingVotes
                ? t("removeConfirm.withVotes", { count: existingVotes })
                : t("removeConfirm.noVotes")}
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

function PollSwitch({
  id,
  label,
  hint,
  checked,
  onCheckedChange,
  disabled,
  nested = false,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  nested?: boolean;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3", nested && "ms-4 border-s ps-3")}>
      <div className={cn("min-w-0 space-y-0.5", disabled && "opacity-60")}>
        <Label htmlFor={id} className="leading-snug">
          {label}
        </Label>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        className="mt-0.5"
      />
    </div>
  );
}
