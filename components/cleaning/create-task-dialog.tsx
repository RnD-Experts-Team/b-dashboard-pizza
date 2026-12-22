"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CleaningError } from "@/lib/api/services/cleaning.service";
import { useCleaningSettings } from "@/lib/hooks/use-cleaning-settings";
import {
  TaskFormFields,
  isDeadlineVisible,
  taskFormSchema,
  useTaskLinkField,
  useTaskStoreOptions,
  num,
  type TaskFormValues,
} from "./task-form-fields";
import { normalizeLinkInput } from "@/lib/cleaning/task-link";
import type { DeadlineMode, ProofMode } from "./task-completion-fields";
import type { CleaningFrequency, CreateTaskPayload } from "@/types/cleaning.types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (payload: CreateTaskPayload) => Promise<unknown>;
}

export function CreateTaskDialog({ open, onOpenChange, onCreate }: Props) {
  const t = useTranslations("cleaningChart.createTaskDialog");
  const { options: storeOptions, isLoading: storesLoading } = useTaskStoreOptions();
  const [frequency, setFrequency] = useState<CleaningFrequency>("weekly");
  const [weekDays, setWeekDays] = useState<number[]>([]);
  const [storeIds, setStoreIds] = useState<number[]>([]);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  // Create starts on "Auto" — the server derives proof from the frequency
  // unless the user picks a side explicitly.
  const [proofMode, setProofMode] = useState<ProofMode>("auto");
  const [deadlineMode, setDeadlineMode] = useState<DeadlineMode>("none");
  const [submitting, setSubmitting] = useState(false);
  const { dueTimeEnabled, defaultDueTime } = useCleaningSettings();

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    setFocus,
    clearErrors,
    formState: { errors },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: { name: "", link: "", interval: "1", dueTime: "" },
  });
  const linkField = useTaskLinkField(setError, setFocus);

  /** Pre-fill the settings' default deadline (`task_default_due_time`), if any. */
  const applyDeadlineDefault = () => {
    setDeadlineMode(defaultDueTime ? "time" : "none");
    setValue("dueTime", defaultDueTime ?? "");
  };

  // The dialog stays mounted while closed, so the default has to be re-applied
  // on every open (and once settings arrive, if they load after the first open).
  useEffect(() => {
    if (open) applyDeadlineDefault();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultDueTime]);

  const toggleWeekday = (n: number) =>
    setWeekDays((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));

  const resetAll = () => {
    reset({ name: "", link: "", interval: "1", dueTime: defaultDueTime ?? "" });
    setFrequency("weekly");
    setWeekDays([]);
    setStoreIds([]);
    setStartsAt("");
    setEndsAt("");
    setProofMode("auto");
    setDeadlineMode(defaultDueTime ? "time" : "none");
  };

  const onSubmit = async (values: TaskFormValues) => {
    // First: it is the field nearest the top, so the cursor lands where the message is.
    if (!linkField.validate(values.link)) return;
    if (!startsAt) return toast.error(t("toasts.startRequired"));
    if (storeIds.length === 0) return toast.error(t("toasts.storeRequired"));
    const intervalHours = num(values.intervalHours);
    if (frequency === "hourly" && !intervalHours) {
      return toast.error(t("toasts.hourlyIntervalRequired"));
    }
    // A hidden control (hourly, or the feature switched off) never contributes
    // a deadline — only a visible "By a time" with a time filled in does.
    const deadlineVisible = isDeadlineVisible(frequency, dueTimeEnabled);
    if (deadlineVisible && deadlineMode === "time" && !values.dueTime) {
      // Say it under the time field and put the cursor there, rather than in a
      // toast that vanishes while the field it is about is out of sight.
      setError("dueTime", { type: "required", message: t("toasts.deadlineRequired") });
      setFocus("dueTime");
      return;
    }

    const link = normalizeLinkInput(values.link);
    const payload: CreateTaskPayload = {
      name: values.name,
      description: values.description || undefined,
      // Optional: no link = the field is left out, never sent empty.
      ...(link ? { link } : {}),
      weight: num(values.weight),
      frequency,
      interval: num(values.interval) ?? 1,
      starts_at: startsAt,
      ends_at: endsAt || null,
      // "Auto" omits the field entirely so the server derives it.
      ...(proofMode !== "auto" ? { photo_required: proofMode === "required" } : {}),
      ...(deadlineVisible
        ? { due_time: deadlineMode === "time" ? values.dueTime || null : null }
        : {}),
      store_ids: storeIds,
      ...(frequency === "weekly" && weekDays.length > 0 ? { week_days: weekDays } : {}),
      ...(frequency === "hourly" ? { interval_hours: intervalHours ?? null } : {}),
    };

    setSubmitting(true);
    try {
      await onCreate(payload);
      toast.success(t("toasts.created", { name: values.name }));
      resetAll();
      onOpenChange(false);
    } catch (err) {
      // A 422 on `link` belongs under the link field, not in a toast.
      if (linkField.showServerError(err)) return;
      toast.error(err instanceof CleaningError ? err.message : t("toasts.failed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) resetAll();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[92vh] gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="text-lg">{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col">
          <div className="max-h-[62vh] overflow-y-auto px-6 py-5">
            <TaskFormFields
              register={register}
              errors={errors}
              frequency={frequency}
              setFrequency={setFrequency}
              weekDays={weekDays}
              toggleWeekday={toggleWeekday}
              startsAt={startsAt}
              setStartsAt={setStartsAt}
              endsAt={endsAt}
              setEndsAt={setEndsAt}
              storeOptions={storeOptions}
              storesLoading={storesLoading}
              storeIds={storeIds}
              setStoreIds={setStoreIds}
              proofMode={proofMode}
              setProofMode={setProofMode}
              allowAutoProof
              deadlineMode={deadlineMode}
              setDeadlineMode={(mode) => {
                clearErrors("dueTime");
                setDeadlineMode(mode);
              }}
              dueTimeEnabled={dueTimeEnabled}
              onLinkInvalid={linkField.reportInvalid}
            />
          </div>

          <DialogFooter className="border-t px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {t("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
