"use client";

import { useTranslations } from "next-intl";
import { AlertCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BUSY_MODES, type BusyMode, type TriggerMetric, type TriggerType } from "@/types/perfect-day-admin.types";
import { isCutoffSupplier, isLimitTrigger, type TriggerForm } from "./model";
import { StoreMultiSelect, type StoreOption } from "./store-multi-select";
import { CONTROL_CLASS, Controls, Help, PlainSelect, Row } from "./trigger-fields";
import { LimitRow } from "./trigger-limit";
import { RepeatsRow } from "./trigger-schedule";
import { DueRow, LateRow, ShowsRow, SourceRows } from "./trigger-timing";
import { TypePicker } from "./trigger-type-picker";
import { usesBusyDays } from "./trigger-types";

/** The trigger card shows this many store chips; the rest read "+N more" (all are in the picker). */
const STORE_CHIPS = 6;

interface Props {
  row: TriggerForm;
  index: number;
  stores: StoreOption[];
  /** The save's refusals of this trigger, in the server's words. */
  errors: string[];
  /** Yesterday's numbers a "missed its limit" trigger can check. */
  metrics: MetricsState;
  onChange: (patch: Partial<TriggerForm>) => void;
  onRemove: () => void;
}

/** The metric catalog as the tab loaded it once for every card. */
export interface MetricsState {
  list: TriggerMetric[];
  isLoading: boolean;
  failed: boolean;
}

/** One trigger as label-left rows: what starts it, when it repeats, due / shows / late, stores, busy days, window. */
export function TriggerCard({ row, index, stores, errors, metrics, onChange, onRemove }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const id = `pd-trigger-${row.key}`;

  const setType = (type: TriggerType) => {
    // The cutoff's supplier is a pick from two families; a vendor filter typed for a delivery is not one.
    const keepSupplier = type !== "supplier_cutoff" || isCutoffSupplier(row.supplier);
    onChange({ type, ...(keepSupplier ? {} : { supplier: "" }) });
  };

  return (
    <section aria-label={t("triggers.rowTitle", { n: index + 1 })} className="min-w-0 rounded-xl border bg-card px-3.5 pb-3 pt-2.5">
      <div className="flex items-center gap-2 pb-1">
        <h3 className="text-[13px] font-semibold">{t("triggers.rowTitle", { n: index + 1 })}</h3>
        <div className="ms-auto flex items-center gap-2">
          <Label htmlFor={`${id}-active`} className="text-xs text-muted-foreground">
            {t("triggers.active")}
          </Label>
          <Switch id={`${id}-active`} checked={row.is_active} onCheckedChange={(v) => onChange({ is_active: v })} />
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={onRemove} aria-label={t("triggers.remove")}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {errors.length > 0 && (
        <div role="alert" className="mb-1 flex gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium">{t("triggers.refused")}</p>
            {errors.map((message) => (
              <p key={message} className="text-muted-foreground">
                {message}
              </p>
            ))}
          </div>
        </div>
      )}

      <TypePicker id={id} type={row.type} onChange={setType} />
      <SourceRows id={id} row={row} onChange={onChange} />
      {isLimitTrigger(row) && (
        <LimitRow id={id} row={row} metrics={metrics.list} metricsLoading={metrics.isLoading} metricsError={metrics.failed} onChange={onChange} />
      )}
      {row.type === "calendar" && <RepeatsRow id={id} row={row} onChange={onChange} />}
      <DueRow id={id} row={row} onChange={onChange} />
      <ShowsRow id={id} row={row} onChange={onChange} />
      <LateRow id={id} row={row} onChange={onChange} />

      <Row label={t("triggers.stores")}>
        <div className="max-w-sm">
          <StoreMultiSelect stores={stores} value={row.store_ids} onChange={(store_ids) => onChange({ store_ids })} maxChips={STORE_CHIPS} />
        </div>
        <Help>{t("triggers.storesHelp")}</Help>
      </Row>

      {usesBusyDays(row.type) && (
        <Row label={t("triggers.busyDays")} labelFor={`${id}-busy`}>
          <Controls>
            <PlainSelect
              id={`${id}-busy`}
              label={t("triggers.busyDays")}
              value={row.busy_days}
              onChange={(v) => onChange({ busy_days: v as BusyMode })}
              options={BUSY_MODES.map((b) => ({ value: b, label: t(`busyMode.${b}`) }))}
            />
          </Controls>
          <Help>{t(`triggers.busyHelp.${row.busy_days}`)}</Help>
        </Row>
      )}

      <Row label={t("triggers.runs")}>
        <Controls>
          <label htmlFor={`${id}-starts`}>{t("triggers.runsFrom")}</label>
          <Input id={`${id}-starts`} type="date" value={row.starts_at} onChange={(e) => onChange({ starts_at: e.target.value })} className={`${CONTROL_CLASS} w-auto`} />
          <label htmlFor={`${id}-ends`}>{t("triggers.runsTo")}</label>
          <Input id={`${id}-ends`} type="date" value={row.ends_at} onChange={(e) => onChange({ ends_at: e.target.value })} className={`${CONTROL_CLASS} w-auto`} />
          <span>{t("triggers.runsOpenEnded")}</span>
        </Controls>
      </Row>
    </section>
  );
}
