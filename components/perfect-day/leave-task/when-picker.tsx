"use client";

import { useId } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { CHIP_ORDER, TOUCH_TARGET, type WhenChoice } from "./constants";
import { FieldError } from "./field-error";
import type { LeaveFormState, StoreClock } from "./form-state";
import { formatChipTime } from "./store-time";

interface WhenPickerProps {
  state: LeaveFormState;
  clock: StoreClock;
  /** The store's today, "YYYY-MM-DD": the earliest day to pick. */
  minDate: string;
  /** Already translated: the form's own check, or what Data said about `appears_at` / `due_at`. */
  error?: string | null;
  onChange: (change: Partial<LeaveFormState>) => void;
}

const CHIP_BASE = "flex flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-start transition-colors focus-visible:outline-2 focus-visible:outline-ring";
const CHIP_ON = "border-primary bg-primary/10 text-foreground";
const CHIP_OFF = "border-border bg-card text-foreground hover:bg-muted";

/** "When": the store's quick times as chips (hidden when Data has no time for them) and a day and time by hand. */
export function WhenPicker({ state, clock, minDate, error, onChange }: WhenPickerProps) {
  const t = useTranslations("perfectDay.leaveTask.when");
  const locale = useLocale();
  const id = useId();
  const { times, zone } = clock;
  const chips = CHIP_ORDER.flatMap((key) => {
    const iso = times?.[key];
    return iso ? [{ key, iso }] : [];
  });
  const choose = (when: WhenChoice) => onChange({ when });
  const optionClass = (on: boolean) => cn(CHIP_BASE, TOUCH_TARGET, on ? CHIP_ON : CHIP_OFF);

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{t("label")}</legend>
      <div role="radiogroup" aria-label={t("label")} className="grid grid-cols-2 gap-2">
        {chips.map(({ key, iso }) => (
          <button key={key} type="button" role="radio" aria-checked={state.when === key} className={optionClass(state.when === key)} onClick={() => choose(key)}>
            <span className="text-[13px] font-medium">{t(key)}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{formatChipTime(iso, zone, locale)}</span>
          </button>
        ))}
        <button type="button" role="radio" aria-checked={state.when === "pick"} className={cn(optionClass(state.when === "pick"), chips.length === 0 && "col-span-2")} onClick={() => choose("pick")}>
          <span className="text-[13px] font-medium">{t("pick")}</span>
        </button>
      </div>
      {state.when === "pick" && (
        <div className="grid grid-cols-2 gap-2">
          <div className="min-w-0 space-y-1">
            <Label htmlFor={`${id}-date`} className="text-xs text-muted-foreground">
              {t("date")}
            </Label>
            <Input id={`${id}-date`} type="date" className="h-10" value={state.pickDate} min={minDate} onChange={(e) => onChange({ pickDate: e.target.value })} />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor={`${id}-time`} className="text-xs text-muted-foreground">
              {t("time")}
            </Label>
            <Input id={`${id}-time`} type="time" className="h-10" value={state.pickTime} onChange={(e) => onChange({ pickTime: e.target.value })} />
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{zone ? t("zoneStore", { zone }) : t("zoneLocal")}</p>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  );
}
