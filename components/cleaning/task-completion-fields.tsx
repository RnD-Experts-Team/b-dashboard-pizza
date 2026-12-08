"use client";

import { useId } from "react";
import type { FieldErrors, UseFormRegister } from "react-hook-form";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { CleaningFrequency } from "@/types/cleaning.types";
import type { TaskFormValues } from "./task-form-fields";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The two "completion rules" a task carries (Dec 2026 guide §1, §5):        */
/*   - Proof on completion — Auto / Required / Not needed                     */
/*   - Deadline            — No deadline / By a time                          */
/*  Shared by the Create and Edit dialogs through TaskFormFields.             */
/* ────────────────────────────────────────────────────────────────────────── */

/** `auto` = omit `photo_required` and let the server derive it from the
 *  frequency (hourly = optional, everything else = required). Only offered
 *  when creating — an existing task always has a concrete value. */
export type ProofMode = "auto" | "required" | "none";
export type DeadlineMode = "none" | "time";

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

/**
 * A labelled single choice as a dropdown. The closed field shows just the
 * choice; the open list shows each choice with what it means, and the meaning of
 * the CURRENT choice stays readable under the field — so nothing is lost by
 * folding what used to be a row of big cards into one line.
 */
export function ChoiceSelect<T extends string>({
  label,
  value,
  onChange,
  options,
  disabled,
  className,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ChoiceOption<T>[];
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  const selected = options.find((option) => option.value === value);
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={(next) => onChange(next as T)} disabled={disabled}>
        <SelectTrigger id={id} className="w-full">
          {/* Only the choice itself — the hint is drawn under the field. */}
          <SelectValue>{selected?.label}</SelectValue>
        </SelectTrigger>
        {/* `popper` opens the list BELOW the field. The default (`item-aligned`)
            slides it over the field so the chosen row lines up with the trigger,
            which hid the label above it. */}
        <SelectContent position="popper" align="start" sideOffset={4}>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} className="items-start py-2">
              <span className="flex flex-col gap-0.5 text-start">
                <span className="font-medium">{option.label}</span>
                {option.hint && (
                  <span className="text-xs font-normal text-muted-foreground">{option.hint}</span>
                )}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selected?.hint && <p className="text-xs text-muted-foreground">{selected.hint}</p>}
    </div>
  );
}

export function ProofField({
  value,
  onChange,
  allowAuto,
}: {
  value: ProofMode;
  onChange: (mode: ProofMode) => void;
  /** Create offers "Auto (by frequency)"; Edit never does. */
  allowAuto: boolean;
}) {
  const t = useTranslations("cleaningChart.taskForm.proof");
  const options: ChoiceOption<ProofMode>[] = [
    ...(allowAuto
      ? [{ value: "auto" as const, label: t("auto"), hint: t("autoHint") }]
      : []),
    { value: "required", label: t("required"), hint: t("requiredHint") },
    { value: "none", label: t("none"), hint: t("noneHint") },
  ];
  return <ChoiceSelect label={t("label")} value={value} onChange={onChange} options={options} />;
}

export function DeadlineField({
  mode,
  onModeChange,
  frequency,
  register,
  errors,
}: {
  mode: DeadlineMode;
  onModeChange: (mode: DeadlineMode) => void;
  /** Never `hourly` — the caller hides this whole control for hourly tasks. */
  frequency: Exclude<CleaningFrequency, "hourly">;
  register: UseFormRegister<TaskFormValues>;
  errors: FieldErrors<TaskFormValues>;
}) {
  const t = useTranslations("cleaningChart.taskForm.deadline");
  return (
    <div className="space-y-3">
      <ChoiceSelect
        label={t("label")}
        value={mode}
        onChange={onModeChange}
        options={[
          { value: "none", label: t("none"), hint: t("noneHint") },
          { value: "time", label: t("time"), hint: t("timeHint") },
        ]}
      />
      {mode === "time" && (
        <div className="space-y-1.5">
          <Label htmlFor="ct-due-time">
            {t("timeLabel")} <span className="text-destructive">*</span>
          </Label>
          <Input id="ct-due-time" type="time" className="w-36" {...register("dueTime")} />
          {errors.dueTime && (
            <p className="text-xs text-destructive">{errors.dueTime.message}</p>
          )}
          <p className="text-xs text-muted-foreground">{t(`hint.${frequency}`)}</p>
        </div>
      )}
    </div>
  );
}
