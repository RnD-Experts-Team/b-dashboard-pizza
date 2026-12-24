"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuthStore } from "@/lib/auth/auth.store";
import { clockTime } from "@/lib/perfect-day/when";
import type { ShiftOption, Step } from "@/types/perfect-day.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The pickers of the new answer types: a date, a store, a shift.           */
/*  Each saves at once (a pick, not typing).                                 */
/* ────────────────────────────────────────────────────────────────────────── */

interface PickProps {
  step: Step;
  value: string;
  onPick: (value: string) => void;
  disabled?: boolean;
}

/** A day (`date` steps): sent as YYYY-MM-DD. */
export function DateField({ step, value, onPick, disabled }: PickProps) {
  return (
    <Input
      type="date"
      value={value}
      onChange={(e) => onPick(e.target.value)}
      aria-label={step.title}
      disabled={disabled}
      className="h-10 w-48 text-sm"
    />
  );
}

/** One of the user's stores (`store` steps): sent as the store number. A saved store outside the list still shows. */
export function StoreField({ step, value, onPick, disabled }: PickProps) {
  const t = useTranslations("perfectDay.answer");
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const options = useMemo(() => {
    const listed = (overviewStores ?? []).flatMap((store) => (store.storeId ? [{ value: store.storeId, label: `${store.name || store.storeId} · ${store.storeId}` }] : []));
    const unique = [...new Map(listed.map((option) => [option.value, option])).values()];
    return value && !unique.some((option) => option.value === value) ? [...unique, { value, label: value }] : unique;
  }, [overviewStores, value]);
  return (
    <Select value={value} onValueChange={onPick} disabled={disabled}>
      <SelectTrigger className="h-10 w-full text-sm" aria-label={step.title}>
        <SelectValue placeholder={t("pickStore")} />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-64">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} className="text-sm">
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const sameDay = (a: Date, b: Date): boolean => a.toDateString() === b.toDateString();

/** "Maria Lopez · Cashier · Today 10:00–16:00". */
function useShiftLabel(): (option: ShiftOption) => string {
  const t = useTranslations("perfectDay.answer");
  const locale = useLocale();
  return (option) => {
    const start = new Date(option.starts_at);
    const today = new Date();
    const day = sameDay(start, today) ? t("today") : new Intl.DateTimeFormat(locale, { weekday: "short" }).format(start);
    const when = `${day} ${clockTime(option.starts_at)}–${clockTime(option.ends_at)}`;
    return [option.employee_name, option.position, when].filter(Boolean).join(" · ");
  };
}

/**
 * A published shift of today or tomorrow (`shift` steps): sent as the assignment id.
 * The list comes with the step while the task is open; a saved shift that is no
 * longer listed shows by its id.
 */
export function ShiftField({ step, value, onPick, disabled }: PickProps) {
  const t = useTranslations("perfectDay.answer");
  const labelOf = useShiftLabel();
  const options = step.shift_options ?? [];
  if (options.length === 0 && !value) return <p className="text-[11px] text-muted-foreground">{t("noShifts")}</p>;
  const listed = options.some((option) => String(option.assignment_id) === value);
  return (
    <Select value={value} onValueChange={onPick} disabled={disabled}>
      <SelectTrigger className="h-10 w-full text-sm" aria-label={step.title}>
        <SelectValue placeholder={t("pickShift")} />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-64">
        {options.map((option) => (
          <SelectItem key={option.assignment_id} value={String(option.assignment_id)} className="text-sm">
            {labelOf(option)}
          </SelectItem>
        ))}
        {value && !listed && (
          <SelectItem value={value} className="text-sm">
            {t("shiftById", { id: value })}
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );
}

/** The words a saved shift reads as, from the step's list when it still has it. */
export function useShiftText(step: Step): (assignmentId: string) => string {
  const t = useTranslations("perfectDay.answer");
  const labelOf = useShiftLabel();
  return (assignmentId) => {
    const option = (step.shift_options ?? []).find((candidate) => String(candidate.assignment_id) === assignmentId);
    return option ? labelOf(option) : t("shiftById", { id: assignmentId });
  };
}
