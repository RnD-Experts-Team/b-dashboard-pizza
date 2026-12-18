"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { FREQUENCY_TYPES, type TriggerFrequency } from "@/types/perfect-day-admin.types";
import { ISO_WEEKDAYS, LAST_WEEK, MONTHS, WEEK_OF_MONTH_VALUES, type MonthlyPattern, type TriggerForm } from "./model";
import { CONTROL_CLASS, ChipButton, Controls, Help, NumberField, PlainSelect, Row, Segmented } from "./trigger-fields";

/** Business-week order of the day chips: the stores' week runs Tuesday to Monday (ISO 2..7, then 1). */
const ISO_MONDAY = 1;
const WEEK_ORDER: readonly number[] = [...ISO_WEEKDAYS.filter((d) => d !== ISO_MONDAY), ISO_MONDAY];
const DEFAULT_INTERVAL = 1;
const MIN_MONTH_DAY = 1;
const MAX_MONTH_DAY = 31;

const nthKey = (value: number): string => (value === LAST_WEEK ? "last" : String(value));

interface Props {
  id: string;
  row: TriggerForm;
  onChange: (patch: Partial<TriggerForm>) => void;
}

/** "Repeats" of a calendar trigger: how often, the weekdays, the day of the month or nth weekday, the yearly date. */
export function RepeatsRow({ id, row, onChange }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const freq = row.frequency_type;
  const every = Math.max(DEFAULT_INTERVAL, Number(row.interval) || DEFAULT_INTERVAL);

  const toggleDay = (day: number) =>
    onChange({ week_days: row.week_days.includes(day) ? row.week_days.filter((d) => d !== day) : [...row.week_days, day] });

  const helpKey = freq === "monthly" ? `monthly${row.monthly_pattern === "nth" ? "Nth" : "Day"}` : freq;

  return (
    <Row label={t("triggers.frequency")}>
      <Controls>
        <Segmented<TriggerFrequency>
          ariaLabel={t("triggers.frequency")}
          value={freq}
          onChange={(frequency_type) => onChange({ frequency_type })}
          options={FREQUENCY_TYPES.map((f) => ({ value: f, label: t(`frequency.${f}`) }))}
        />
        <span className="w-1.5" aria-hidden="true" />
        <label htmlFor={`${id}-every`}>{t("triggers.every")}</label>
        <Input
          id={`${id}-every`}
          type="number"
          inputMode="numeric"
          min={DEFAULT_INTERVAL}
          value={row.interval}
          onChange={(e) => onChange({ interval: e.target.value })}
          className={`${CONTROL_CLASS} w-14`}
        />
        <span>{t(`triggers.everyUnit.${freq}`, { n: every })}</span>
      </Controls>

      {freq === "weekly" && (
        <Controls className="pt-1">
          <div role="group" aria-label={t("triggers.weekDays")} className="flex flex-wrap gap-1">
            {WEEK_ORDER.map((day) => (
              <ChipButton key={day} on={row.week_days.includes(day)} onClick={() => toggleDay(day)} className="min-w-11">
                {t(`weekdayShort.${day}`)}
              </ChipButton>
            ))}
          </div>
        </Controls>
      )}

      {freq === "monthly" && (
        <Controls className="pt-1">
          <PlainSelect
            id={`${id}-pattern`}
            label={t("triggers.monthlyPattern")}
            value={row.monthly_pattern}
            onChange={(v) => onChange({ monthly_pattern: v as MonthlyPattern })}
            options={[
              { value: "day", label: t("triggers.patternDay") },
              { value: "nth", label: t("triggers.patternNth") },
            ]}
          />
          {row.monthly_pattern === "day" ? (
            <>
              <label htmlFor={`${id}-monthday`}>{t("triggers.onDay")}</label>
              <Input
                id={`${id}-monthday`}
                type="number"
                inputMode="numeric"
                min={MIN_MONTH_DAY}
                max={MAX_MONTH_DAY}
                value={row.month_day}
                onChange={(e) => onChange({ month_day: e.target.value })}
                className={`${CONTROL_CLASS} w-14`}
              />
              <span>{t("triggers.ofTheMonth")}</span>
            </>
          ) : (
            <>
              <PlainSelect
                id={`${id}-nth`}
                label={t("triggers.nth")}
                value={row.week_of_month === null ? "" : String(row.week_of_month)}
                placeholder={t("triggers.choose")}
                onChange={(v) => onChange({ week_of_month: Number(v) })}
                options={WEEK_OF_MONTH_VALUES.map((v) => ({ value: String(v), label: t(`nth.${nthKey(v)}`) }))}
              />
              <PlainSelect
                id={`${id}-nthday`}
                label={t("triggers.weekday")}
                value={row.week_day === null ? "" : String(row.week_day)}
                placeholder={t("triggers.choose")}
                onChange={(v) => onChange({ week_day: Number(v) })}
                options={WEEK_ORDER.map((d) => ({ value: String(d), label: t(`weekday.${d}`) }))}
              />
            </>
          )}
        </Controls>
      )}

      {freq === "yearly" && (
        <Controls className="pt-1">
          <PlainSelect
            id={`${id}-month`}
            label={t("triggers.month")}
            value={row.year_month === null ? "" : String(row.year_month)}
            placeholder={t("triggers.choose")}
            onChange={(v) => onChange({ year_month: Number(v) })}
            options={MONTHS.map((m) => ({ value: String(m), label: t(`month.${m}`) }))}
          />
          <NumberField id={`${id}-monthday`} label={t("triggers.monthDay")} value={row.month_day} onChange={(month_day) => onChange({ month_day })} min={MIN_MONTH_DAY} max={MAX_MONTH_DAY} />
        </Controls>
      )}

      <Help>{t(`triggers.repeatHelp.${helpKey}`)}</Help>
    </Row>
  );
}
