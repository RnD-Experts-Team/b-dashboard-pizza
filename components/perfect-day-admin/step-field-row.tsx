"use client";

import { useId, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The small parts of the step editor: a label-left row, a compact Select,   */
/*  a compact checkbox and the one-line help under a control.                 */
/* ────────────────────────────────────────────────────────────────────────── */

/** Compact control look shared by the inputs of the step editor (h-7, 13px). */
export const COMPACT_INPUT = "h-7 px-2 py-0 text-[13px] md:text-[13px]";

interface FieldRowProps {
  label: string;
  /** The id of the control the label names; leave out when the row holds several controls. */
  htmlFor?: string;
  /** A red star after the label. */
  required?: boolean;
  /** The first row of a section has no rule above it. */
  first?: boolean;
  children: ReactNode;
}

/** One label-left row: the label column (6.5rem) and the controls with their help line. */
export function FieldRow({ label, htmlFor, required, first, children }: FieldRowProps) {
  const labelId = useId();
  const text = (
    <>
      {label}
      {required && <span className="text-destructive"> *</span>}
    </>
  );
  const labelClass = "pt-1.5 text-xs font-semibold text-foreground/80";
  return (
    <div className={cn("grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-x-3 py-1.5", !first && "border-t border-border/60")}>
      {htmlFor ? (
        <label htmlFor={htmlFor} className={labelClass}>
          {text}
        </label>
      ) : (
        <span id={labelId} className={labelClass}>
          {text}
        </span>
      )}
      <div role={htmlFor ? undefined : "group"} aria-labelledby={htmlFor ? undefined : labelId} className="min-w-0">
        {children}
      </div>
    </div>
  );
}

/** The line of controls inside a row. */
export function Controls({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground", className)}>{children}</div>;
}

/** The plain one-line explanation under a control. */
export function HelpLine({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <p id={id} className="mt-1 text-xs leading-snug text-muted-foreground">
      {children}
    </p>
  );
}

/** The example inside a help line. */
export function Example({ children }: { children: ReactNode }) {
  return <span className="text-sky-700 dark:text-sky-400">{children}</span>;
}

export interface CompactOption {
  value: string;
  label: string;
  /** A disabled option says why in its own label. */
  disabled?: boolean;
}

interface CompactSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: CompactOption[];
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
}

/** A Select with the compact trigger (h-7, 13px). */
export function CompactSelect({ value, onChange, options, id, ariaLabel, placeholder, className }: CompactSelectProps) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} size="sm" aria-label={ariaLabel} className={cn("data-[size=sm]:h-7 gap-1 px-2 py-0 text-[13px]", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} disabled={option.disabled} className="text-[13px]">
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface ToggleBoxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** A checkbox with its label beside it, as a small inline toggle. */
export function ToggleBox({ label, checked, onChange }: ToggleBoxProps) {
  const id = useId();
  return (
    <span className="inline-flex items-center gap-1.5">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} className="size-3.5 rounded-sm" />
      <label htmlFor={id} className="cursor-pointer text-xs text-foreground">
        {label}
      </label>
    </span>
  );
}
