"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Flag, MessageSquareText, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { blankItem, type DraftItem } from "@/lib/perfect-day/draft";
import { TONES } from "@/lib/perfect-day/palette";
import { cn } from "@/lib/utils";
import type { Step } from "@/types/perfect-day.types";
import type { Pace } from "../use-step-autosave";

/** Units offered while typing a free row's unit (any text is accepted). */
const UNIT_SUGGESTIONS = ["case", "bag", "lb", "each"] as const;
/** Flag rules whose rows carry a "resolved" switch. */
const RESOLVABLE_RULES: ReadonlySet<string> = new Set(["unresolved", "second_differs"]);

/** Sources whose rows come with the amount expected on hand today. */
const ON_HAND_SOURCES: ReadonlySet<string> = new Set(["dough_sauce", "pressed_dough"]);

const NUMBER_INPUT = "h-8 px-2 text-end text-xs tabular-nums";
const TEXT_INPUT = "h-8 px-2 text-xs";

interface ItemListFieldProps {
  step: Step;
  items: DraftItem[];
  onChange: (items: DraftItem[], pace?: Pace) => void;
  /** A typed field lost focus or got Enter: save now. */
  onCommit: () => void;
  disabled?: boolean;
}

/** Enter in a field ends the edit, which saves it. */
const commitOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Enter") e.currentTarget.blur();
};

const expectedText = (value: DraftItem["expected"]): string => (value === null || value === undefined ? "–" : String(value));

/** Which columns this list has, from the step's setup. */
function columnsOf(step: Step, items: DraftItem[]) {
  const free = step.item_source === "free" || (step.items ?? []).length === 0;
  return {
    free,
    // A free list without a value label is names and notes ("what was wrong"): the note is its text.
    value: !free || !!step.item_value_label,
    second: !!step.item_second_label,
    // Dough and sauce always show the column: a missing amount reads "–", never as something to fill in.
    expected: ON_HAND_SOURCES.has(step.item_source ?? "") || items.some((row) => row.asked && row.expected !== null && row.expected !== undefined),
    // A target next to the second number ("of 80").
    target: items.some((row) => row.secondExpected !== null),
    resolved: RESOLVABLE_RULES.has(step.item_flag_rule ?? ""),
  };
}

type Columns = ReturnType<typeof columnsOf>;

/** The grid of one wide row: name, expected, value, second, resolved, then the row's own buttons. */
function gridOf(cols: Columns): string {
  const parts = [
    "minmax(0,1fr)",
    cols.expected ? "4.5rem" : null,
    cols.value ? "4.75rem" : null,
    cols.second ? (cols.target ? "7rem" : "4.25rem") : null,
    cols.resolved ? "3.75rem" : null,
    // The note and remove buttons: a set width, so the headings (a grid of their own) line up with the rows.
    `${(cols.value ? 1.75 : 0) + (cols.free ? 1.75 : 0)}rem`,
  ];
  return parts.filter(Boolean).join(" ");
}

interface RowProps {
  row: DraftItem;
  cols: Columns;
  labels: { expected: string; value: string; second: string };
  disabled?: boolean;
  onPatch: (patch: Partial<DraftItem>, pace?: Pace) => void;
  onRemove: () => void;
  onCommit: () => void;
}

function ItemRow({ row, cols, labels, disabled, onPatch, onRemove, onCommit }: RowProps) {
  const t = useTranslations("perfectDay.items");
  const [noteOpen, setNoteOpen] = useState(() => row.note.trim() !== "");
  // Without a value column the note is the row's own text, always shown.
  const noteIsText = !cols.value;
  const showNote = noteIsText || noteOpen;

  const name = row.asked ? (
    <span className="flex min-w-0 items-center gap-1.5 text-xs">
      {row.flagged && <Flag className={cn("size-3 shrink-0", TONES.due.text)} aria-label={t("flagged")} />}
      <span className="min-w-0 truncate font-medium">{row.label}</span>
      {row.unit && <span className="shrink-0 text-muted-foreground">· {row.unit}</span>}
    </span>
  ) : (
    <span className="flex min-w-0 items-center gap-1.5">
      {row.flagged && <Flag className={cn("size-3 shrink-0", TONES.due.text)} aria-label={t("flagged")} />}
      <Input
        value={row.label}
        onChange={(e) => onPatch({ label: e.target.value })}
        onBlur={onCommit}
        onKeyDown={commitOnEnter}
        placeholder={t("itemPlaceholder")}
        aria-label={t("item")}
        disabled={disabled}
        className={cn(TEXT_INPUT, "min-w-0 flex-1")}
      />
      {cols.value && (
        <Input
          value={row.unit}
          onChange={(e) => onPatch({ unit: e.target.value })}
          onBlur={onCommit}
          onKeyDown={commitOnEnter}
          placeholder={t("unit")}
          aria-label={t("unit")}
          list="pd-item-units"
          disabled={disabled}
          className={cn(TEXT_INPUT, "w-12 shrink-0")}
        />
      )}
    </span>
  );

  const numberField = (key: "value" | "second", label: string) => (
    <Input
      inputMode="decimal"
      value={row[key]}
      onChange={(e) => onPatch({ [key]: e.target.value })}
      onBlur={onCommit}
      onKeyDown={commitOnEnter}
      aria-label={`${row.label || t("item")} · ${label}`}
      disabled={disabled}
      className={cn(NUMBER_INPUT, row[key].trim() !== "" && !Number.isFinite(Number(row[key])) && "border-destructive")}
    />
  );
  const secondField = (
    <span className="flex items-center gap-1.5">
      {numberField("second", labels.second)}
      {row.secondExpected !== null && (
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t("ofTarget", { target: expectedText(row.secondExpected) })}</span>
      )}
    </span>
  );
  const resolvedSwitch = (
    <Switch
      checked={row.resolved === true}
      onCheckedChange={(on) => onPatch({ resolved: on }, "now")}
      aria-label={`${row.label || t("item")} · ${t("resolved")}`}
      disabled={disabled}
    />
  );
  const actions = (
    <span className="flex items-center justify-end">
      {!noteIsText && (
        <button
          type="button"
          onClick={() => setNoteOpen((open) => !open)}
          aria-label={t("note")}
          aria-pressed={noteOpen}
          disabled={disabled}
          className={cn("flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground", row.note.trim() && "text-foreground")}
        >
          <MessageSquareText className="size-3.5" aria-hidden="true" />
        </button>
      )}
      {!row.asked && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("remove")}
          disabled={disabled}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </span>
  );
  const note = showNote && (
    <Input
      value={row.note}
      onChange={(e) => onPatch({ note: e.target.value })}
      onBlur={onCommit}
      onKeyDown={commitOnEnter}
      placeholder={noteIsText ? t("whatPlaceholder") : t("notePlaceholder")}
      aria-label={`${row.label || t("item")} · ${t("note")}`}
      disabled={disabled}
      className={cn(TEXT_INPUT, "w-full")}
    />
  );

  /** A field with its small label, for the stacked (narrow) layout. */
  const labelled = (label: string, field: ReactNode) => (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-[10px] text-muted-foreground">{label}</span>
      {field}
    </label>
  );

  return (
    <li className={cn("rounded-md px-1.5 py-1", row.flagged && cn("shadow-[inset_2px_0_0] shadow-amber-500 dark:shadow-amber-400", TONES.due.tint))}>
      {/* Wide: one grid row. */}
      <div className="hidden items-center gap-x-2 @md:grid" style={{ gridTemplateColumns: gridOf(cols) }}>
        {name}
        {cols.expected && <span className="text-end text-xs tabular-nums text-muted-foreground">{expectedText(row.expected)}</span>}
        {cols.value && numberField("value", labels.value)}
        {cols.second && (row.asksSecond ? secondField : <span />)}
        {cols.resolved && <span className="flex justify-center">{resolvedSwitch}</span>}
        {actions}
      </div>
      {/* Narrow: the name, then its fields under it. */}
      <div className="flex flex-col gap-1.5 @md:hidden">
        <div className="flex items-center gap-1">
          <span className="min-w-0 flex-1">{name}</span>
          {actions}
        </div>
        {(cols.expected || cols.value || cols.second || cols.resolved) && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))] gap-1.5">
            {cols.expected && labelled(labels.expected, <span className="flex h-8 items-center text-xs tabular-nums text-muted-foreground">{expectedText(row.expected)}</span>)}
            {cols.value && labelled(labels.value, numberField("value", labels.value))}
            {cols.second && row.asksSecond && labelled(labels.second, secondField)}
            {cols.resolved && labelled(t("resolved"), <span className="flex h-8 items-center">{resolvedSwitch}</span>)}
          </div>
        )}
      </div>
      {note && <div className="mt-1">{note}</div>}
    </li>
  );
}

/**
 * An item list: the rows the step asks for (fixed, or filled by a source with
 * today's expected amounts), or typed rows for a free list. One or two number
 * columns, a resolved switch where the flag rule needs one, a note per row.
 * A row the server flagged is tinted amber. Wide rows on the page, stacked in the
 * 400 px panels (a container query, so the same card works in both).
 */
export function ItemListField({ step, items, onChange, onCommit, disabled }: ItemListFieldProps) {
  const t = useTranslations("perfectDay.items");
  const cols = columnsOf(step, items);
  const labels = {
    expected: ON_HAND_SOURCES.has(step.item_source ?? "") ? t("expectedOnHand") : t("expected"),
    value: step.item_value_label || t("value"),
    second: step.item_second_label || "",
  };
  const flagged = items.filter((row) => row.flagged).length;

  const patchRow = (key: string, patch: Partial<DraftItem>, pace?: Pace) =>
    onChange(
      items.map((row) => (row.key === key ? { ...row, ...patch } : row)),
      pace,
    );
  const removeRow = (key: string) => {
    const rest = items.filter((row) => row.key !== key);
    onChange(rest.length > 0 ? rest : [blankItem()], "now");
  };

  return (
    <div className="@container">
      <datalist id="pd-item-units">
        {UNIT_SUGGESTIONS.map((unit) => (
          <option key={unit} value={unit} />
        ))}
      </datalist>
      <div
        aria-hidden="true"
        className="hidden items-end gap-x-2 px-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground @md:grid"
        style={{ gridTemplateColumns: gridOf(cols) }}
      >
        <span>{t("item")}</span>
        {cols.expected && <span className="text-end">{labels.expected}</span>}
        {cols.value && <span className="text-end">{labels.value}</span>}
        {cols.second && <span className="text-end">{labels.second}</span>}
        {cols.resolved && <span className="text-center">{t("resolved")}</span>}
        <span />
      </div>
      <ul className="flex flex-col gap-0.5">
        {items.map((row) => (
          <ItemRow
            key={row.key}
            row={row}
            cols={cols}
            labels={labels}
            disabled={disabled}
            onPatch={(patch, pace) => patchRow(row.key, patch, pace)}
            onRemove={() => removeRow(row.key)}
            onCommit={onCommit}
          />
        ))}
      </ul>
      <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
        {cols.free && !disabled ? (
          <button
            type="button"
            onClick={() => onChange([...items, blankItem()], "typing")}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <Plus className="size-3" aria-hidden="true" />
            {t("addRow")}
          </button>
        ) : (
          <span />
        )}
        {flagged > 0 && (
          <span className={cn("inline-flex items-center gap-1 text-[11px]", TONES.due.text)}>
            <Flag className="size-3" aria-hidden="true" />
            {t("flaggedCount", { count: flagged })}
          </span>
        )}
      </div>
    </div>
  );
}
