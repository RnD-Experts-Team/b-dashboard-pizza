"use client";

import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ITEM_FLAG_RULES, ITEM_SOURCES, type ItemFlagRule, type ItemSource } from "@/types/perfect-day-admin.types";
import {
  ITEM_COLUMN_LABEL_MAX,
  ITEM_LABEL_MAX,
  ITEM_UNIT_MAX,
  emptyItem,
  moveItem,
  usesFixedItems,
  type ItemForm,
  type StepForm,
} from "./model";
import { COMPACT_INPUT, CompactSelect, Controls, FieldRow, HelpLine } from "./step-field-row";

const NONE = "none";

interface Props {
  step: StepForm;
  onChange: (patch: Partial<StepForm>) => void;
}

/**
 * The item_list part of a step, as label-left rows: where the rows come from and when a row is flagged,
 * the two number columns, and (fixed source) the rows themselves, edited and reordered like the choices.
 * It renders rows to sit inside the step's section; the plain words come from one help line.
 */
export function ItemListFields({ step, onChange }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const id = `pd-items-${step.key}`;

  const setSource = (source: ItemSource) => {
    // A fixed list starts with one empty row so the inline editor is not blank.
    onChange({ item_source: source, items: source === "fixed" && step.items.length === 0 ? [emptyItem()] : step.items });
  };

  const setItem = (index: number, patch: Partial<ItemForm>) => {
    onChange({ items: step.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  };

  const sourceHelp = step.item_source ? t(`itemSource.${step.item_source}.hint`) : t("itemList.sourceNone");
  const flagHelp = step.item_flag_rule ? t(`itemFlagRule.${step.item_flag_rule}.hint`) : t("itemList.flagNoneHint");

  return (
    <>
      <FieldRow label={t("itemList.list")} required>
        <Controls>
          <label htmlFor={`${id}-source`}>{t("itemList.source")}</label>
          <CompactSelect
            id={`${id}-source`}
            value={step.item_source ?? ""}
            onChange={(v) => setSource(v as ItemSource)}
            placeholder={t("triggers.choose")}
            className="min-w-40"
            options={ITEM_SOURCES.map((source) => ({ value: source, label: t(`itemSource.${source}.label`) }))}
          />
          <label htmlFor={`${id}-flag`} className="ms-1.5">
            {t("itemList.flagRule")}
          </label>
          <CompactSelect
            id={`${id}-flag`}
            value={step.item_flag_rule ?? NONE}
            onChange={(v) => onChange({ item_flag_rule: v === NONE ? null : (v as ItemFlagRule) })}
            className="min-w-40"
            options={[
              { value: NONE, label: t("itemList.flagNone") },
              ...ITEM_FLAG_RULES.map((rule) => ({ value: rule, label: t(`itemFlagRule.${rule}.label`) })),
            ]}
          />
        </Controls>
        <HelpLine>
          {sourceHelp} {flagHelp}
        </HelpLine>
      </FieldRow>

      <FieldRow label={t("itemList.columns")}>
        <Controls>
          <label htmlFor={`${id}-value`}>{t("itemList.valueLabel")}</label>
          <Input
            id={`${id}-value`}
            className={`${COMPACT_INPUT} w-32`}
            maxLength={ITEM_COLUMN_LABEL_MAX}
            value={step.item_value_label}
            placeholder={t("itemList.valueLabelPlaceholder")}
            onChange={(e) => onChange({ item_value_label: e.target.value })}
          />
          <label htmlFor={`${id}-second`} className="ms-1.5">
            {t("itemList.secondLabel")}
            {step.item_flag_rule === "second_differs" && <span className="text-destructive"> *</span>}
          </label>
          <Input
            id={`${id}-second`}
            className={`${COMPACT_INPUT} w-32`}
            maxLength={ITEM_COLUMN_LABEL_MAX}
            value={step.item_second_label}
            placeholder={t("itemList.secondLabelPlaceholder")}
            onChange={(e) => onChange({ item_second_label: e.target.value })}
          />
        </Controls>
        <HelpLine>{t("itemList.secondLabelHint")}</HelpLine>
      </FieldRow>

      {usesFixedItems(step) && (
        <FieldRow label={t("itemList.rows")} required>
          {step.items.length === 0 && <HelpLine>{t("itemList.rowsEmpty")}</HelpLine>}
          <ol className="space-y-1">
            {step.items.map((item, index) => (
              <li key={item.key} className="flex items-center gap-1">
                <span className="w-5 shrink-0 text-end text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                <Input
                  className={`${COMPACT_INPUT} min-w-0 flex-1`}
                  maxLength={ITEM_LABEL_MAX}
                  value={item.label}
                  placeholder={t("itemList.rowLabel")}
                  aria-label={t("itemList.rowLabel")}
                  onChange={(e) => setItem(index, { label: e.target.value })}
                />
                <Input
                  className={`${COMPACT_INPUT} w-20 shrink-0`}
                  maxLength={ITEM_UNIT_MAX}
                  value={item.unit}
                  placeholder={t("itemList.rowUnit")}
                  aria-label={t("itemList.rowUnit")}
                  onChange={(e) => setItem(index, { unit: e.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  disabled={index === 0}
                  onClick={() => onChange({ items: moveItem(step.items, index, -1) })}
                  aria-label={t("steps.moveUp")}
                >
                  <ArrowUp className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  disabled={index === step.items.length - 1}
                  onClick={() => onChange({ items: moveItem(step.items, index, 1) })}
                  aria-label={t("steps.moveDown")}
                >
                  <ArrowDown className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0 text-destructive hover:text-destructive"
                  onClick={() => onChange({ items: step.items.filter((_, i) => i !== index) })}
                  aria-label={t("itemList.removeRow")}
                >
                  <X className="size-3.5" />
                </Button>
              </li>
            ))}
          </ol>
          <Button type="button" variant="outline" size="sm" className="mt-1.5 h-7 px-2 text-xs" onClick={() => onChange({ items: [...step.items, emptyItem()] })}>
            <Plus className="size-3.5" />
            {t("itemList.addRow")}
          </Button>
        </FieldRow>
      )}
    </>
  );
}
