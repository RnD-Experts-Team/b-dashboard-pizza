"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { useLimitWords } from "@/components/perfect-day/use-limit-words";
import { UNIT_AFFIX } from "@/lib/perfect-day/limit";
import { LIMIT_COMPARISONS, type LimitComparison, type TriggerMetric } from "@/types/perfect-day-admin.types";
import type { TriggerForm } from "./model";
import { CONTROL_CLASS, Controls, Example, Help, PlainSelect, Row, Segmented } from "./trigger-fields";

interface Props {
  id: string;
  row: TriggerForm;
  /** The catalog from `GET /engine/trigger-metrics`; empty while loading or when it could not load. */
  metrics: TriggerMetric[];
  metricsLoading: boolean;
  metricsError: boolean;
  onChange: (patch: Partial<TriggerForm>) => void;
}

/**
 * The "Limit" row of a pos_limit trigger: which of yesterday's numbers, how it is compared and the limit.
 * Picking a metric fills in its suggested comparison and limit while the limit is still empty.
 */
export function LimitRow({ id, row, metrics, metricsLoading, metricsError, onChange }: Props) {
  const t = useTranslations("perfectDayAdmin.triggers.limit");
  const words = useLimitWords();
  const metric = metrics.find((m) => m.key === row.metric) ?? null;
  const unit = metric?.unit ?? "count";
  const affix = UNIT_AFFIX[unit];

  const pickMetric = (key: string) => {
    const picked = metrics.find((m) => m.key === key);
    const suggested = row.limit_value.trim() === "" ? picked?.suggested : null;
    onChange({ metric: key, ...(suggested ? { comparison: suggested.comparison, limit_value: String(suggested.limit) } : {}) });
  };

  const placeholder = metricsLoading ? t("loading") : t("pickMetric");
  const options = metrics.map((m) => ({ value: m.key, label: words.metricName(m.key, m.label) }));
  // A saved metric the catalog no longer lists stays visible, so the row never looks empty.
  const unknown = row.metric !== "" && !metric && !metricsLoading ? [{ value: row.metric, label: row.metric }] : [];
  const example = metric && row.limit_value.trim() !== "" ? words.condition(words.metricName(metric.key, metric.label), row.comparison, row.limit_value, unit) : null;

  return (
    <Row label={t("label")} labelFor={`${id}-metric`}>
      <Controls>
        <PlainSelect
          id={`${id}-metric`}
          label={t("metric")}
          value={row.metric}
          onChange={pickMetric}
          options={[...options, ...unknown]}
          placeholder={placeholder}
          className="min-w-44"
        />
      </Controls>
      <Controls>
        <Segmented<LimitComparison>
          ariaLabel={t("comparison")}
          value={row.comparison}
          onChange={(comparison) => onChange({ comparison })}
          options={LIMIT_COMPARISONS.map((c) => ({ value: c, label: t(`comparisons.${c}`) }))}
        />
        <span className="inline-flex items-center gap-1">
          {affix.before && <span aria-hidden="true">{affix.before}</span>}
          <label htmlFor={`${id}-limit`} className="sr-only">
            {t("value")}
          </label>
          <Input
            id={`${id}-limit`}
            type="text"
            inputMode="decimal"
            dir="ltr"
            value={row.limit_value}
            onChange={(e) => onChange({ limit_value: e.target.value })}
            className={`${CONTROL_CLASS} w-24 tabular-nums`}
          />
          {affix.after && <span aria-hidden="true">{affix.after}</span>}
        </span>
      </Controls>
      {metricsError && <Help className="text-destructive">{t("loadFailed")}</Help>}
      <Help>
        {metric ? <span>{words.metricHelp(metric.key, metric.description)} </span> : null}
        {example ? <Example>{t("example", { condition: example })}</Example> : <span>{t("help")}</span>}
      </Help>
    </Row>
  );
}
