"use client";

import type {
  UseFormRegister,
  FieldErrors,
  UseFormSetError,
  UseFormSetFocus,
} from "react-hook-form";
import { useTranslations } from "next-intl";
import { z } from "zod";
import { Store } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { MultiSelect, type MultiSelectOption } from "@/components/shared/multi-select";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/lib/auth/auth.store";
import type { CleaningFrequency } from "@/types/cleaning.types";
import { CleaningError } from "@/lib/api/services/cleaning.service";
import { validateTaskLink } from "@/lib/cleaning/task-link";
import {
  ChoiceSelect,
  DeadlineField,
  ProofField,
  type DeadlineMode,
  type ProofMode,
} from "./task-completion-fields";

export const FREQUENCIES: CleaningFrequency[] = ["daily", "weekly", "monthly", "hourly"];
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

export const taskFormSchema = z.object({
  name: z.string().min(1, "Name is required").max(255),
  description: z.string().max(1000).optional(),
  /** Reference URL (http/https, ≤ 2048). Checked by `validateTaskLink` on submit —
   *  not here, so the message is translated and sits under the field. */
  link: z.string().optional(),
  weight: z.string().optional(),
  interval: z.string().optional(),
  intervalHours: z.string().optional(),
  /** Deadline `"HH:MM"` — only meaningful while the deadline control is set to
   *  "By a time"; the dialogs enforce that, an empty value otherwise means
   *  "no deadline" (the API takes `null`). */
  dueTime: z.string().optional(),
});
export type TaskFormValues = z.infer<typeof taskFormSchema>;

export function num(v: string | undefined): number | undefined {
  if (v == null || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Reusable store-options loader — shared by Create and Edit dialogs.
 *
 * Sourced from the auth store's `overviewStores` (loaded once at login from
 * /auth/general-overview) instead of `storeService.getStores()` — that endpoint
 * lists every company store and requires an elevated permission most roles that
 * can create cleaning tasks don't have, which 403s. `overviewStores` is already
 * scoped to the stores the current user can access, same source the sidebar's
 * own store switcher uses.
 */
export function useTaskStoreOptions() {
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const options: MultiSelectOption<number>[] = overviewStores.map((s) => ({
    value: Number(s.id),
    label: s.name || s.storeId || s.id,
    hint: s.storeId,
  }));
  return { options, isLoading: false };
}

/**
 * The reference link's checks for the create and edit dialogs, in one place.
 *  - `validate(raw)` — before sending: false (and the message is under the field,
 *    cursor in it) when it is not an http(s) link of at most 2048 characters;
 *  - `showServerError(err)` — a `422` on `link` from the server goes under the same
 *    field instead of a toast; returns whether it did;
 *  - `reportInvalid(raw)` — for the input's `onInvalid`: `type="url"` makes the
 *    browser block a value like `sop.example.com` with its own untranslated bubble,
 *    so we replace the bubble with our message.
 */
export function useTaskLinkField(
  setError: UseFormSetError<TaskFormValues>,
  setFocus: UseFormSetFocus<TaskFormValues>
) {
  const t = useTranslations("cleaningChart.taskForm");
  const say = (message: string) => setError("link", { type: "validate", message });
  return {
    validate(raw: string | undefined): boolean {
      const check = validateTaskLink(raw);
      if (check === "ok") return true;
      say(check === "too_long" ? t("linkTooLong") : t("linkInvalid"));
      setFocus("link");
      return false;
    },
    showServerError(err: unknown): boolean {
      const message = err instanceof CleaningError ? err.fieldErrors?.link?.[0] : undefined;
      if (!message) return false;
      say(message);
      setFocus("link");
      return true;
    },
    reportInvalid(raw: string | undefined) {
      say(validateTaskLink(raw) === "too_long" ? t("linkTooLong") : t("linkInvalid"));
    },
  };
}

interface TaskFormFieldsProps {
  register: UseFormRegister<TaskFormValues>;
  errors: FieldErrors<TaskFormValues>;
  frequency: CleaningFrequency;
  setFrequency: (f: CleaningFrequency) => void;
  weekDays: number[];
  toggleWeekday: (n: number) => void;
  startsAt: string;
  setStartsAt: (v: string) => void;
  endsAt: string;
  setEndsAt: (v: string) => void;
  storeOptions: MultiSelectOption<number>[];
  storesLoading: boolean;
  storeIds: number[];
  setStoreIds: (ids: number[]) => void;
  proofMode: ProofMode;
  setProofMode: (mode: ProofMode) => void;
  /** Create offers "Auto (by frequency)"; Edit shows the task's real value. */
  allowAutoProof: boolean;
  deadlineMode: DeadlineMode;
  setDeadlineMode: (mode: DeadlineMode) => void;
  /** Settings flag `task_due_time_enabled` — `false` hides the deadline entirely. */
  dueTimeEnabled: boolean;
  /** The link input's `onInvalid` (see `useTaskLinkField.reportInvalid`). */
  onLinkInvalid?: (raw: string) => void;
}

/**
 * Whether the deadline control is shown for a frequency. Hourly tasks have no
 * deadline ("every 2 hours, before 10:00" contradicts itself), and the whole
 * feature can be switched off in settings. The dialogs use this too, so a
 * hidden control never leaves an invisible value in a payload.
 */
export function isDeadlineVisible(frequency: CleaningFrequency, dueTimeEnabled: boolean): boolean {
  return dueTimeEnabled && frequency !== "hourly";
}

/**
 * The task create/edit form body — no Dialog wrapper, no footer, so both
 * CreateTaskDialog and EditTaskDialog render an IDENTICAL form (per the
 * guide: "Edit reuses the same form, prefilled").
 */
export function TaskFormFields({
  register,
  errors,
  frequency,
  setFrequency,
  weekDays,
  toggleWeekday,
  startsAt,
  setStartsAt,
  endsAt,
  setEndsAt,
  storeOptions,
  storesLoading,
  storeIds,
  setStoreIds,
  proofMode,
  setProofMode,
  allowAutoProof,
  deadlineMode,
  setDeadlineMode,
  dueTimeEnabled,
  onLinkInvalid,
}: TaskFormFieldsProps) {
  const t = useTranslations("cleaningChart.taskForm");
  const tFreq = useTranslations("cleaningChart.frequency");
  const tWeekday = useTranslations("cleaningChart.weekday");
  return (
    <div className="space-y-6">
      {/* ── Basics ── */}
      <section className="space-y-4">
        <h3 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("sections.details")}
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ct-name">
              {t("name")} <span className="text-destructive">*</span>
            </Label>
            <Input id="ct-name" {...register("name")} placeholder={t("namePlaceholder")} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ct-desc">{t("description")}</Label>
            <Textarea
              id="ct-desc"
              {...register("description")}
              rows={2}
              placeholder={t("descriptionPlaceholder")}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ct-link">{t("link")}</Label>
            {/* A URL is always left-to-right, even inside an Arabic form. */}
            <Input
              id="ct-link"
              type="url"
              dir="ltr"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder={t("linkPlaceholder")}
              aria-invalid={errors.link ? true : undefined}
              aria-describedby="ct-link-hint"
              {...register("link")}
              onInvalid={(e) => {
                // Keep the browser's own (untranslated) bubble out of the way —
                // cancelling it also cancels the browser's focus jump, so do it here.
                e.preventDefault();
                e.currentTarget.focus();
                onLinkInvalid?.(e.currentTarget.value);
              }}
            />
            <p
              id="ct-link-hint"
              className={cn("text-xs", errors.link ? "text-destructive" : "text-muted-foreground")}
            >
              {errors.link?.message || t("linkHint")}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-weight">{t("weight")}</Label>
            <Input
              id="ct-weight"
              type="number"
              min={0}
              max={100}
              placeholder={t("weightPlaceholder")}
              {...register("weight")}
            />
          </div>
        </div>
      </section>

      {/* ── Completion rules: proof + deadline ── */}
      <section className="space-y-4">
        <h3 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("sections.completion")}
        </h3>
        {/* Side by side from sm: two short dropdowns instead of two rows of cards. */}
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <ProofField value={proofMode} onChange={setProofMode} allowAuto={allowAutoProof} />
          {isDeadlineVisible(frequency, dueTimeEnabled) && frequency !== "hourly" && (
            <DeadlineField
              mode={deadlineMode}
              onModeChange={setDeadlineMode}
              frequency={frequency}
              register={register}
              errors={errors}
            />
          )}
        </div>
      </section>

      {/* ── Schedule ── */}
      <section className="space-y-4">
        <h3 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("sections.schedule")}
        </h3>

        <div className="grid items-start gap-4 sm:grid-cols-2">
          <ChoiceSelect<CleaningFrequency>
            label={t("frequency")}
            value={frequency}
            onChange={setFrequency}
            options={FREQUENCIES.map((f) => ({
              value: f,
              label: tFreq(f),
              hint: t(`frequencyHint.${f}`),
            }))}
          />
          <div className="space-y-1.5">
            <Label htmlFor="ct-interval">{t("repeatEvery")}</Label>
            <div className="flex items-center gap-2">
              <Input
                id="ct-interval"
                type="number"
                min={1}
                className="w-20"
                {...register("interval")}
              />
              <span className="text-sm text-muted-foreground">
                {t(`intervalUnit.${frequency}`)}
              </span>
            </div>
          </div>

          {frequency === "hourly" && (
            <div className="space-y-1.5">
              <Label htmlFor="ct-hours">
                {t("everyXHours")} <span className="text-destructive">*</span>
              </Label>
              <Input id="ct-hours" type="number" min={1} max={24} {...register("intervalHours")} />
            </div>
          )}
        </div>

        {frequency === "weekly" && (
          <div className="space-y-1.5">
            <Label>{t("weekdaysLabel")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleWeekday(d)}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                    weekDays.includes(d)
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-muted"
                  )}
                >
                  {tWeekday(String(d))}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>
              {t("startsOn")} <span className="text-destructive">*</span>
            </Label>
            <DatePicker value={startsAt} onChange={setStartsAt} />
          </div>
          <div className="space-y-1.5">
            <Label>
              {t("endsOn")}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                {t("endsOnHint")}
              </span>
            </Label>
            <DatePicker value={endsAt} onChange={setEndsAt} />
          </div>
        </div>
      </section>

      {/* ── Stores ── */}
      <section className="space-y-4">
        <h3 className="font-heading text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("sections.stores")}
        </h3>
        <div className="space-y-1.5">
          <Label>
            {t("storesLabel")} <span className="text-destructive">*</span>
          </Label>
          <MultiSelect<number>
            options={storeOptions}
            selected={storeIds}
            onChange={setStoreIds}
            icon={<Store className="h-4 w-4 text-muted-foreground" />}
            placeholder={storesLoading ? t("storesLoading") : t("storesPlaceholder")}
            searchPlaceholder={t("storesSearchPlaceholder")}
            emptyText={storesLoading ? t("storesLoadingShort") : t("storesEmpty")}
            disabled={storesLoading}
          />
          {storeIds.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {storeIds.length === 1
                ? t("storesSelectedCount", { count: storeIds.length })
                : t("storesSelectedCountPlural", { count: storeIds.length })}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

/** Skeleton shown while EditTaskDialog fetches the full task before rendering the form. */
export function TaskFormSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="h-3 w-24 animate-pulse rounded bg-muted" />
        <div className="h-9 animate-pulse rounded-md bg-muted" />
        <div className="h-16 animate-pulse rounded-md bg-muted" />
        <div className="grid grid-cols-2 gap-4">
          <div className="h-9 animate-pulse rounded-md bg-muted" />
          <div className="h-9 animate-pulse rounded-md bg-muted" />
        </div>
      </div>
      <div className="space-y-4">
        <div className="h-3 w-20 animate-pulse rounded bg-muted" />
        <div className="grid grid-cols-2 gap-4">
          <div className="h-9 animate-pulse rounded-md bg-muted" />
          <div className="h-9 animate-pulse rounded-md bg-muted" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="h-9 animate-pulse rounded-md bg-muted" />
          <div className="h-9 animate-pulse rounded-md bg-muted" />
        </div>
      </div>
      <div className="space-y-4">
        <div className="h-3 w-28 animate-pulse rounded bg-muted" />
        <div className="h-9 animate-pulse rounded-md bg-muted" />
      </div>
    </div>
  );
}
