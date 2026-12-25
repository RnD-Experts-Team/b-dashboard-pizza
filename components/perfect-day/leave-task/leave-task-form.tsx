"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import { CalendarClock, Loader2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { perfectDayService } from "@/lib/api/services/perfect-day.service";
import type { TaskInstance } from "@/types/perfect-day.types";
import { DETAILS_MIN_ROWS, TITLE_MAX, TOUCH_TARGET, WHOLE_STORE } from "./constants";
import { FieldError } from "./field-error";
import { appearsAtOf, emptyState, hasProblems, stateFromTask, toInput, toPatch, validate, type FormProblems, type LeaveFormState, type StoreClock } from "./form-state";
import { PhotoField } from "./photo-field";
import { failureOf, fieldText, hasUnplacedFailure, type Failure } from "./server-errors";
import { formatRowTime, zonedToday } from "./store-time";
import { WhenPicker } from "./when-picker";

/** The button's words: new or edit, at rest or while the write is running. */
const SUBMIT_KEY = {
  new: { idle: "submit", busy: "submitting" },
  edit: { idle: "save", busy: "saving" },
} as const;

export interface LeaveTaskFormProps {
  /** Store NUMBER. */
  store: string;
  clock: StoreClock;
  managers: { id: number; name: string }[];
  /** The task being edited, or null for a new one. The parent re-keys the form when it changes. */
  editing: TaskInstance | null;
  /** The write went through. */
  onSaved: (task: TaskInstance, mode: "created" | "updated") => void;
  /** Leaves Edit without saving. */
  onCancelEdit: () => void;
}

/**
 * "Leave a task": what to do, details and one picture; beside them (below in the panel) when and for whom. The
 * footer says in words what will happen. Creates a task, or edits one already left.
 */
export function LeaveTaskForm({ store, clock, managers, editing, onSaved, onCancelEdit }: LeaveTaskFormProps) {
  const t = useTranslations("perfectDay.leaveTask");
  const locale = useLocale();
  const id = useId();
  const [state, setState] = useState<LeaveFormState>(() => (editing ? stateFromTask(editing, clock) : emptyState(clock, Date.now())));
  const [minDate] = useState(() => zonedToday(Date.now(), clock.zone));
  const [problems, setProblems] = useState<FormProblems>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);
  const fields = useMemo(() => failure?.fields ?? {}, [failure]);

  const change = (patch: Partial<LeaveFormState>) => {
    setState((current) => ({ ...current, ...patch }));
    setProblems({});
  };

  const send = async (current: LeaveFormState, appearsAt: string) => {
    if (!editing) return { task: await perfectDayService.leaveTask(store, toInput(current, appearsAt)), mode: "created" as const };
    const patch = toPatch(current, editing, appearsAt);
    if (Object.keys(patch).length === 0) return null;
    return { task: await perfectDayService.updateHandover(store, editing.id, patch), mode: "updated" as const };
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(state, clock, Date.now());
    const appearsAt = appearsAtOf(state, clock);
    if (hasProblems(found) || appearsAt === null) {
      setProblems(found);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const sent = await send(state, appearsAt);
      if (sent) onSaved(sent.task, sent.mode);
      else onCancelEdit();
    } catch (err) {
      setFailure(failureOf(err));
    } finally {
      setPending(false);
    }
  };

  const whenError = problems.when ? t(`errors.${problems.when}`) : fieldText(fields, ["appears_at", "due_at"]);
  const titleError = problems.title ? t(`errors.${problems.title}`) : fieldText(fields, ["title"]);
  const generalError = failure && (hasUnplacedFailure(failure) || Object.keys(failure.fields).length === 0) ? failure.message || t("errors.generic") : null;

  const appearsAt = appearsAtOf(state, clock);
  const forManager = managers.find((manager) => String(manager.id) === state.forUser)?.name;
  const time = appearsAt ? formatRowTime(appearsAt, clock.zone, locale) : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {editing && (
        <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs">
          <p className="min-w-0 flex-1 truncate">{t("editing", { title: editing.title ?? editing.template.name })}</p>
          <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" onClick={onCancelEdit}>
            <X className="size-4" aria-hidden="true" />
            <span className="sr-only">{t("cancelEdit")}</span>
          </Button>
        </div>
      )}
      <div className="grid gap-4 @xl/leave:grid-cols-2 @xl/leave:gap-6">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-title`} className="text-sm font-medium">
              {t("fields.title")}
            </Label>
            <Input
              id={`${id}-title`}
              className="h-10"
              value={state.title}
              maxLength={TITLE_MAX}
              placeholder={t("fields.titlePlaceholder")}
              aria-invalid={!!titleError}
              aria-describedby={titleError ? `${id}-title-error` : undefined}
              onChange={(e) => change({ title: e.target.value })}
            />
            <FieldError id={`${id}-title-error`} message={titleError} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-details`} className="text-sm font-medium">
              {t("fields.details")} <span className="text-xs font-normal text-muted-foreground">{t("optional")}</span>
            </Label>
            <Textarea
              id={`${id}-details`}
              rows={DETAILS_MIN_ROWS}
              value={state.details}
              placeholder={t("fields.detailsPlaceholder")}
              aria-invalid={!!fieldText(fields, ["details"])}
              onChange={(e) => change({ details: e.target.value })}
            />
            <FieldError id={`${id}-details-error`} message={fieldText(fields, ["details"])} />
          </div>
          {!editing && <PhotoField file={state.photo} error={fieldText(fields, ["files"])} onChange={(photo) => change({ photo })} />}
        </div>
        <div className="space-y-4">
          <WhenPicker state={state} clock={clock} minDate={minDate} error={whenError} onChange={change} />
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-for`} className="text-sm font-medium">
              {t("fields.for")}
            </Label>
            <Select value={state.forUser} onValueChange={(forUser) => change({ forUser })}>
              <SelectTrigger id={`${id}-for`} className={`${TOUCH_TARGET} w-full`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={WHOLE_STORE}>{t("fields.wholeStore")}</SelectItem>
                {managers.map((manager) => (
                  <SelectItem key={manager.id} value={String(manager.id)}>
                    {manager.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id={`${id}-for-error`} message={fieldText(fields, ["for_user_id"])} />
          </div>
        </div>
      </div>
      {generalError && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {generalError}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
        <p className="flex min-w-48 flex-1 items-center gap-2 text-xs text-muted-foreground">
          <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
          {time ? (forManager ? t("summary.person", { time, name: forManager }) : t("summary.store", { time })) : t("summary.pickTime")}
        </p>
        <Button type="submit" className={`${TOUCH_TARGET} min-w-40 flex-1 gap-2 @xl/leave:flex-none`} disabled={pending} aria-busy={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {t(SUBMIT_KEY[editing ? "edit" : "new"][pending ? "busy" : "idle"])}
        </Button>
      </div>
    </form>
  );
}
