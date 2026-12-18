"use client";

import { useId, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Small building blocks of the compact trigger card: a label-left row, a    */
/*  help line, a segmented control, a number input and a number-with-unit     */
/*  field (minutes, hours, days).                                             */
/* ────────────────────────────────────────────────────────────────────────── */

/** h-8 controls with 13px text, whatever the breakpoint (the primitives grow to text-sm from md). */
export const CONTROL_CLASS = "h-8 text-[13px] md:text-[13px]";

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

/** One labelled row: a 104px label column, then the controls and their one help line. */
export function Row({ label, labelFor, children }: { label: string; labelFor?: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-3 gap-y-0.5 border-t border-border/60 py-2 first:border-t-0 sm:grid-cols-[104px_minmax(0,1fr)]">
      {labelFor ? (
        <label htmlFor={labelFor} className="pt-1.5 text-xs font-semibold text-foreground/80">
          {label}
        </label>
      ) : (
        <span className="pt-1.5 text-xs font-semibold text-foreground/80">{label}</span>
      )}
      <div className="min-w-0 space-y-1">{children}</div>
    </div>
  );
}

/** A line of controls: wraps on a narrow card. */
export function Controls({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground", className)}>{children}</div>;
}

/** The one short explanation under a control. */
export function Help({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-xs leading-relaxed text-muted-foreground", className)}>{children}</p>;
}

/** An example inside a help line. */
export function Example({ children }: { children: ReactNode }) {
  return <span className="text-sky-700 dark:text-sky-300">{children}</span>;
}

interface SegmentedProps<T extends string> {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}

/** A row of toggle buttons where exactly one is on. */
export function Segmented<T extends string>({ options, value, onChange, ariaLabel }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-1">
      {options.map((o) => (
        <ChipButton key={o.value} on={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </ChipButton>
      ))}
    </div>
  );
}

/** A small toggle button: on = filled. Used by the segmented control and the weekday chips. */
export function ChipButton({ on, onClick, children, className }: { on: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-7 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background text-foreground hover:bg-accent",
        className,
      )}
    >
      {children}
    </button>
  );
}

interface NumberFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  className?: string;
  invalid?: boolean;
}

/** A number input whose label is read aloud only (the visible words around it say the same). */
export function NumberField({ id, label, value, onChange, min, max, className, invalid }: NumberFieldProps) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        className={cn(CONTROL_CLASS, "w-16", className)}
      />
    </>
  );
}

type UnitKey = "minutes" | "hours" | "days";
const UNITS: ReadonlyArray<{ key: UnitKey; factor: number }> = [
  { key: "minutes", factor: 1 },
  { key: "hours", factor: MINUTES_PER_HOUR },
  { key: "days", factor: MINUTES_PER_DAY },
];
const factorOf = (unit: UnitKey): number => UNITS.find((u) => u.key === unit)?.factor ?? 1;

/** The biggest unit a whole number of minutes divides into evenly (0 and junk read as minutes). */
function unitOf(minutes: string): UnitKey {
  const n = Math.abs(Number(minutes));
  if (!Number.isFinite(n) || n === 0) return "minutes";
  if (n % MINUTES_PER_DAY === 0) return "days";
  return n % MINUTES_PER_HOUR === 0 ? "hours" : "minutes";
}

interface DurationFieldProps {
  id: string;
  label: string;
  /** Whole minutes, as a string ("" = nothing typed). */
  minutes: string;
  onChange: (minutes: string) => void;
  min?: number;
  invalid?: boolean;
}

/** A length of time typed as a number and a unit (minutes, hours, days); the value is always minutes. */
export function DurationField({ id, label, minutes, onChange, min = 0, invalid }: DurationFieldProps) {
  const t = useTranslations("perfectDayAdmin");
  const unitId = useId();
  const [unit, setUnit] = useState<UnitKey>(() => unitOf(minutes));
  const factor = factorOf(unit);
  const shown = minutes === "" || !Number.isFinite(Number(minutes)) ? "" : String(Number(minutes) / factor);

  const setNumber = (text: string) => onChange(text === "" ? "" : String(Math.round(Number(text) * factor)));
  const setUnitKeepingNumber = (next: UnitKey) => {
    setUnit(next);
    if (shown !== "") onChange(String(Math.round(Number(shown) * factorOf(next))));
  };

  return (
    <>
      <NumberField id={id} label={label} value={shown} onChange={setNumber} min={min / factor} invalid={invalid} />
      <label htmlFor={unitId} className="sr-only">
        {t("triggers.unitLabel")}
      </label>
      <Select value={unit} onValueChange={(v) => setUnitKeepingNumber(v as UnitKey)}>
        <SelectTrigger id={unitId} size="sm" className={cn(CONTROL_CLASS, "w-auto gap-1.5 px-2")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {UNITS.map((u) => (
            <SelectItem key={u.key} value={u.key}>
              {t(`triggers.unit.${u.key}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}

interface PlainSelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string; disabled?: boolean }>;
  className?: string;
  placeholder?: string;
}

/** A compact Select with a read-aloud label. */
export function PlainSelect({ id, label, value, onChange, options, className, placeholder }: PlainSelectProps) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} size="sm" className={cn(CONTROL_CLASS, "w-auto gap-1.5 px-2", className)}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
