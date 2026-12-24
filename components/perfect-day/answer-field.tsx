"use client";

import type { KeyboardEvent } from "react";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { MultiSelectOption } from "@/components/shared/multi-select";
import { DEBRIEF_SLUG } from "@/lib/perfect-day/debrief";
import { cn } from "@/lib/utils";
import type { StepDraft } from "@/lib/perfect-day/draft";
import type { Step } from "@/types/perfect-day.types";
import { PasteNoteButton } from "./debrief/paste-note-button";
import type { Pace } from "./use-step-autosave";
import { EmployeesField } from "./fields/employees-field";
import { ItemListField } from "./fields/item-list-field";
import { DateField, ShiftField, StoreField } from "./fields/pick-fields";
import { RatingField } from "./fields/rating-field";
import { OverflowText } from "./overflow-text";

/** The store's employees, loaded once by the task and shared by its steps. */
export interface EmployeeList {
  options: MultiSelectOption[];
  isLoading: boolean;
  error: string | null;
}

interface AnswerFieldProps {
  step: Step;
  draft: StepDraft;
  /** Picks save at once (`now`), typed text after a pause (`typing`, the default). */
  onChange: (patch: Partial<StepDraft>, pace?: Pace) => void;
  /** A typed field lost focus or got Enter: save it now. */
  onCommit: () => void;
  /** A step that only needs confirming. */
  onConfirm: () => void;
  /** The step has a saved result. */
  saved: boolean;
  employees: EmployeeList;
  /** Who the task is about, named by a rating step. */
  subjectName?: string | null;
  /** A typed number the server could not read: it is not sent. */
  invalid?: boolean;
  disabled?: boolean;
}

// Even pills that share the row (and wrap evenly on narrow panels); quiet until picked.
const CHOICE_BASE =
  "flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-center text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50";
const CHOICE_ON = "border-primary bg-primary text-primary-foreground";
const CHOICE_OFF = "border-border bg-muted/40 text-foreground hover:bg-muted";
const INVALID = "border-destructive focus-visible:ring-destructive/30";

function ChoiceButtons({
  options,
  selected,
  onPick,
  disabled,
  label,
}: {
  options: Array<{ id: string; label: string }>;
  selected: string | null;
  onPick: (id: string) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={selected === option.id}
          disabled={disabled}
          onClick={() => onPick(option.id)}
          className={cn(CHOICE_BASE, selected === option.id ? CHOICE_ON : CHOICE_OFF)}
        >
          {/* A single button is a "Done": ticked once it is pressed. */}
          {options.length === 1 && selected === option.id && <Check className="size-4 shrink-0" aria-hidden="true" />}
          <OverflowText className="block truncate">{option.label}</OverflowText>
        </button>
      ))}
    </div>
  );
}

/** Enter in a one-line field ends the edit, which saves it. */
const commitOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Enter") e.currentTarget.blur();
};

/** The store's employees from the Hiring list; a name field when that list cannot load. */
function EmployeeField({
  draft,
  onChange,
  onCommit,
  employees,
  disabled,
  label,
}: Pick<AnswerFieldProps, "draft" | "onChange" | "onCommit" | "employees" | "disabled"> & { label: string }) {
  const t = useTranslations("perfectDay.answer");
  const { options, isLoading, error } = employees;

  if (error) {
    return (
      <Input
        value={draft.employeeName}
        onChange={(e) => onChange({ employeeName: e.target.value, employeeId: null })}
        onBlur={onCommit}
        onKeyDown={commitOnEnter}
        placeholder={t("employeeName")}
        aria-label={label}
        disabled={disabled}
        className="h-10 text-sm"
      />
    );
  }
  return (
    <Select
      value={draft.employeeId === null ? "" : String(draft.employeeId)}
      onValueChange={(value) => onChange({ employeeId: Number(value), employeeName: "" }, "now")}
      disabled={disabled || isLoading}
    >
      <SelectTrigger className="h-10 w-full text-sm" aria-label={label}>
        <SelectValue placeholder={isLoading ? t("loadingEmployees") : t("pickEmployee")} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={String(option.value)} className="text-sm">
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The answer input of a step, chosen by its `answer_type`. */
export function AnswerField({ step, draft, onChange, onCommit, onConfirm, saved, employees, subjectName, invalid, disabled }: AnswerFieldProps) {
  const t = useTranslations("perfectDay.answer");
  const label = step.title;

  if (step.answer_type === "none") {
    // Only a step with no proof to give is confirmed by a tap; one with a proof is confirmed by the proof.
    if (step.proof_type !== "none") return null;
    return (
      <ChoiceButtons
        label={label}
        disabled={disabled}
        selected={saved ? "confirm" : null}
        onPick={() => {
          if (!saved) onConfirm();
        }}
        options={[{ id: "confirm", label: t("confirm") }]}
      />
    );
  }

  if (step.answer_type === "boolean") {
    return (
      <ChoiceButtons
        label={label}
        disabled={disabled}
        selected={draft.value === "" ? null : draft.value}
        onPick={(value) => onChange({ value }, "now")}
        options={[
          { id: "1", label: t("yes") },
          { id: "0", label: t("no") },
        ]}
      />
    );
  }

  if (step.answer_type === "choice") {
    return (
      <ChoiceButtons
        label={label}
        disabled={disabled}
        selected={draft.choiceId === null ? null : String(draft.choiceId)}
        onPick={(id) => onChange({ choiceId: Number(id) }, "now")}
        options={step.choices.map((choice) => ({ id: String(choice.id), label: choice.label }))}
      />
    );
  }

  if (step.item_source === "employees") {
    return <EmployeesField items={draft.items} employees={employees} onChange={(items) => onChange({ items }, "now")} label={label} disabled={disabled} />;
  }

  if (step.answer_type === "item_list") {
    return <ItemListField step={step} items={draft.items} onChange={(items, pace) => onChange({ items }, pace)} onCommit={onCommit} disabled={disabled} />;
  }

  // Picks save at once.
  const pickers: Partial<Record<Step["answer_type"], typeof DateField>> = { date: DateField, store: StoreField, shift: ShiftField };
  const Picker = pickers[step.answer_type];
  if (Picker) return <Picker step={step} value={draft.value} onPick={(value) => onChange({ value }, "now")} disabled={disabled} />;

  if (step.answer_type === "rating") {
    return <RatingField value={draft.value} onPick={(value) => onChange({ value }, "now")} label={label} subject={subjectName} disabled={disabled} />;
  }

  if (step.answer_type === "employee") {
    return <EmployeeField draft={draft} onChange={onChange} onCommit={onCommit} employees={employees} disabled={disabled} label={label} />;
  }

  if (step.answer_type === "text") {
    return (
      <div className="space-y-2">
        <Textarea
          value={draft.value}
          onChange={(e) => onChange({ value: e.target.value })}
          onBlur={onCommit}
          aria-label={label}
          disabled={disabled}
          rows={step.slug === DEBRIEF_SLUG ? 7 : 2}
          className="min-h-0 text-sm"
        />
        {step.slug === DEBRIEF_SLUG && !disabled && <PasteNoteButton text={draft.value} onPaste={(value) => onChange({ value }, "now")} />}
      </div>
    );
  }

  // number, money, decimal
  return (
    <div className="relative">
      {step.answer_type === "money" && (
        <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
      )}
      <Input
        type="text"
        inputMode="decimal"
        value={draft.value}
        onChange={(e) => onChange({ value: e.target.value })}
        onBlur={onCommit}
        onKeyDown={commitOnEnter}
        aria-label={label}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        className={cn("h-10 text-sm tabular-nums", step.answer_type === "money" && "ps-7", invalid && INVALID)}
      />
    </div>
  );
}
