"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { CUTOFF_SUPPLIERS, DUE_ZONES, type DueZone } from "@/types/perfect-day-admin.types";
import { MAX_REPEAT_MINUTES, MIN_REPEAT_MINUTES, ORDER_SUPPLIER_MAX, isCutoffSupplier, usesDayDue, type TriggerForm } from "./model";
import { CONTROL_CLASS, Controls, DurationField, Example, Help, NumberField, PlainSelect, Row } from "./trigger-fields";
import { MAX_DUE_DAY_OFFSET, hasOwnTiming } from "./trigger-types";

type Patch = (patch: Partial<TriggerForm>) => void;

interface BaseProps {
  id: string;
  row: TriggerForm;
  onChange: Patch;
}

/** What a mode switch fills in when the field it reveals is still 0. */
const DEFAULT_SHOWS_BEFORE_MINUTES = "60";
const DEFAULT_LATE_AFTER_MINUTES = "60";
const NO_MINUTES = "0";
const DAY_OFFSETS: readonly number[] = Array.from({ length: MAX_DUE_DAY_OFFSET + 1 }, (_, i) => i);

type Direction = "before" | "after";
const SIGN: Record<Direction, number> = { before: -1, after: 1 };

/** A magnitude typed by the person, with its direction, as the signed minutes the engine stores. */
function signed(magnitude: string, dir: Direction): string {
  if (magnitude === "") return "";
  return String(SIGN[dir] * Math.abs(Number(magnitude)) || 0);
}
const magnitudeOf = (offset: string): string => (offset === "" || !Number.isFinite(Number(offset)) ? "" : String(Math.abs(Number(offset))));

/* ── The source a type reads: spacing of the checks, a supplier family, a vendor filter ── */

export function SourceRows({ id, row, onChange }: BaseProps) {
  const t = useTranslations("perfectDayAdmin");
  if (row.type === "interval") {
    return (
      <Row label={t("triggers.checks")} labelFor={`${id}-repeat`}>
        <Controls>
          <span>{t("triggers.every")}</span>
          <NumberField
            id={`${id}-repeat`}
            label={t("triggers.repeatMinutes")}
            value={row.repeat_minutes}
            onChange={(repeat_minutes) => onChange({ repeat_minutes })}
            min={MIN_REPEAT_MINUTES}
            max={MAX_REPEAT_MINUTES}
          />
          <span>{t("triggers.checksUnit")}</span>
        </Controls>
        <Help>{t("triggers.repeatMinutesHint", { min: MIN_REPEAT_MINUTES, max: MAX_REPEAT_MINUTES })}</Help>
      </Row>
    );
  }
  if (row.type === "supplier_cutoff") {
    return (
      <Row label={t("triggers.cutoffSupplier")} labelFor={`${id}-supplier`}>
        <Controls>
          <PlainSelect
            id={`${id}-supplier`}
            label={t("triggers.cutoffSupplier")}
            value={isCutoffSupplier(row.supplier) ? row.supplier : ""}
            placeholder={t("triggers.choose")}
            onChange={(supplier) => onChange({ supplier })}
            options={CUTOFF_SUPPLIERS.map((family) => ({ value: family, label: t(`cutoffSupplier.${family}`) }))}
          />
        </Controls>
        <Help>{t("triggers.cutoffSupplierHint")}</Help>
      </Row>
    );
  }
  if (row.type === "order_delivery") {
    return (
      <Row label={t("triggers.orderSupplier")} labelFor={`${id}-vendor`}>
        <Controls>
          <Input
            id={`${id}-vendor`}
            maxLength={ORDER_SUPPLIER_MAX}
            value={row.supplier}
            placeholder={t("triggers.orderSupplierPlaceholder")}
            onChange={(e) => onChange({ supplier: e.target.value })}
            className={`${CONTROL_CLASS} w-56`}
          />
        </Controls>
        <Help>{t("triggers.orderSupplierHint")}</Help>
      </Row>
    );
  }
  return null;
}

/* ── Due ── */

export function DueRow({ id, row, onChange }: BaseProps) {
  const t = useTranslations("perfectDayAdmin");
  const [dir, setDir] = useState<Direction>(Number(row.offset_minutes) > 0 ? "after" : "before");

  if (!hasOwnTiming(row.type)) {
    return (
      <Row label={t("triggers.due")}>
        <Help>{t(`triggers.dueNow.${row.type}`)}</Help>
      </Row>
    );
  }

  if (usesDayDue(row.type)) {
    const dueDay = Number(row.due_day_offset) || 0;
    const days = DAY_OFFSETS.includes(dueDay) ? DAY_OFFSETS : [...DAY_OFFSETS, dueDay];
    const hasExtra = row.offset_minutes !== "" && row.offset_minutes !== NO_MINUTES;
    return (
      <Row label={t("triggers.due")}>
        <Controls>
          <PlainSelect
            id={`${id}-dueday`}
            label={t("triggers.dueDayOffset")}
            value={String(dueDay)}
            onChange={(v) => onChange({ due_day_offset: v })}
            options={days.map((n) => ({ value: String(n), label: t("triggers.dueDayOption", { n }) }))}
          />
          <span>{t("triggers.at")}</span>
          <label htmlFor={`${id}-duetime`} className="sr-only">
            {t("triggers.dueTime")}
          </label>
          <Input
            id={`${id}-duetime`}
            type="time"
            value={row.due_time}
            onChange={(e) => onChange({ due_time: e.target.value })}
            className={`${CONTROL_CLASS} w-28`}
          />
          <PlainSelect
            id={`${id}-zone`}
            label={t("triggers.dueZone")}
            value={row.due_zone}
            onChange={(v) => onChange({ due_zone: v as DueZone })}
            options={DUE_ZONES.map((z) => ({ value: z, label: t(z === "store" ? "triggers.zoneStore" : "triggers.zoneDamascus") }))}
          />
        </Controls>
        <Help>
          {t(row.due_zone === "store" ? "triggers.zoneHelp.store" : "triggers.zoneHelp.damascus")}
          {row.due_time === "" && ` ${t("triggers.dueTimeEmpty")}`}
        </Help>
        {hasExtra && (
          <>
            <Controls className="pt-1">
              <span>{t("triggers.extraOffset")}</span>
              <NumberField
                id={`${id}-extra`}
                label={t("triggers.extraOffset")}
                value={row.offset_minutes}
                onChange={(offset_minutes) => onChange({ offset_minutes })}
                className="w-20"
              />
              <span>{t("triggers.unit.minutes")}</span>
            </Controls>
            <Help>{t("triggers.extraOffsetHelp")}</Help>
          </>
        )}
      </Row>
    );
  }

  const magnitude = magnitudeOf(row.offset_minutes);
  const exampleKey = row.type === "store_open" || row.type === "shift_start" ? row.type : "other";
  return (
    <Row label={t("triggers.due")}>
      <Controls>
        <DurationField
          id={`${id}-offset`}
          label={t("triggers.offsetMinutes")}
          minutes={magnitude}
          onChange={(m) => onChange({ offset_minutes: signed(m, dir) })}
        />
        <PlainSelect
          id={`${id}-dir`}
          label={t("triggers.beforeOrAfter")}
          value={dir}
          onChange={(v) => {
            setDir(v as Direction);
            onChange({ offset_minutes: signed(magnitude, v as Direction) });
          }}
          options={[
            { value: "before", label: t("triggers.before") },
            { value: "after", label: t("triggers.after") },
          ]}
        />
        <span>{t(`triggers.event.${row.type}`)}</span>
      </Controls>
      <Help>
        {t("triggers.offsetHelp")} <Example>{t(`triggers.offsetEg.${exampleKey}`)}</Example>
      </Help>
    </Row>
  );
}

/* ── Shows ── */

type ShowsMode = "start" | "before";

export function ShowsRow({ id, row, onChange }: BaseProps) {
  const t = useTranslations("perfectDayAdmin");
  const dayType = usesDayDue(row.type);
  const [mode, setMode] = useState<ShowsMode>(Number(row.appear_before_minutes) > 0 ? "before" : "start");
  if (!hasOwnTiming(row.type)) return null;

  const kind = dayType ? "day" : "event";
  const pick = (next: ShowsMode) => {
    setMode(next);
    if (next === "start") onChange({ appear_before_minutes: NO_MINUTES });
    else if (Number(row.appear_before_minutes) <= 0) onChange({ appear_before_minutes: DEFAULT_SHOWS_BEFORE_MINUTES });
  };

  return (
    <Row label={t("triggers.shows")} labelFor={`${id}-shows`}>
      <Controls>
        <PlainSelect
          id={`${id}-shows`}
          label={t("triggers.shows")}
          value={mode}
          onChange={(v) => pick(v as ShowsMode)}
          options={[
            { value: "start", label: t(`triggers.showsStart.${kind}`) },
            { value: "before", label: t(`triggers.showsBefore.${kind}`) },
          ]}
        />
        {mode === "before" && (
          <>
            <DurationField
              id={`${id}-appear`}
              label={t("triggers.appearBefore")}
              minutes={row.appear_before_minutes}
              onChange={(appear_before_minutes) => onChange({ appear_before_minutes })}
            />
            <span>{t(`triggers.showsSuffix.${kind}`)}</span>
          </>
        )}
      </Controls>
      <Help>{t(`triggers.showsHelp.${kind}.${mode}`)}</Help>
    </Row>
  );
}

/* ── Late ── */

type LateMode = "after" | "never";

export function LateRow({ id, row, onChange }: BaseProps) {
  const t = useTranslations("perfectDayAdmin");
  const [mode, setMode] = useState<LateMode>(row.late_after_minutes === "" ? "never" : "after");
  if (row.type === "sensor_out_of_range") return null;

  const pick = (next: LateMode) => {
    setMode(next);
    onChange({ late_after_minutes: next === "never" ? "" : DEFAULT_LATE_AFTER_MINUTES });
  };

  return (
    <Row label={t("triggers.late")} labelFor={`${id}-late`}>
      <Controls>
        <PlainSelect
          id={`${id}-late`}
          label={t("triggers.late")}
          value={mode}
          onChange={(v) => pick(v as LateMode)}
          options={[
            { value: "after", label: t("triggers.lateAfterOption") },
            { value: "never", label: t("triggers.neverLate") },
          ]}
        />
        {mode === "after" && (
          <>
            <DurationField
              id={`${id}-lateafter`}
              label={t("triggers.lateAfter")}
              minutes={row.late_after_minutes}
              onChange={(late_after_minutes) => onChange({ late_after_minutes })}
              invalid={row.late_after_minutes === ""}
            />
            <span>{t("triggers.lateSuffix")}</span>
          </>
        )}
      </Controls>
      <Help>{t(`triggers.lateHelp.${mode}`)}</Help>
    </Row>
  );
}
