"use client";

import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTriggerMetrics } from "@/lib/hooks/use-perfect-day-admin";
import { emptyTrigger, type TriggerForm } from "./model";
import { useStoreOptions } from "./store-multi-select";
import { TimesGuideLink } from "./times-guide";
import { TriggerCard, type MetricsState } from "./trigger-card";
import { TriggerPreview } from "./trigger-preview";

const SKELETON_ROWS = 2;

interface Props {
  /** The saved template's id; null while the template is unsaved (the preview then asks to save first). */
  templateId: number | null;
  rows: TriggerForm[];
  onChange: (rows: TriggerForm[]) => void;
  isLoading: boolean;
  /** Set when saved triggers could not be read; the editor then refuses to replace them. */
  loadError: string | null;
  /** What the last save refused, by row (e.g. a task that would be due before it shows). */
  errors?: Record<number, string[]>;
}

export function TriggersTab({ templateId, rows, onChange, isLoading, loadError, errors = {} }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const stores = useStoreOptions();
  const metricsLoad = useTriggerMetrics();
  const metrics: MetricsState = { list: metricsLoad.data, isLoading: metricsLoad.isLoading, failed: metricsLoad.error !== null };

  const update = (index: number, patch: Partial<TriggerForm>) => {
    onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
          <Skeleton key={i} className="h-40 w-full" />
        ))}
      </div>
    );
  }

  if (loadError) {
    return <div className="rounded-lg border border-dashed py-10 text-center text-sm text-destructive">{loadError}</div>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p className="text-sm text-muted-foreground">{t("triggers.intro")}</p>
        <TimesGuideLink />
      </div>
      {rows.length === 0 && <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">{t("triggers.empty")}</div>}

      {rows.map((row, index) => (
        <div key={row.key} className="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <TriggerCard
            row={row}
            index={index}
            stores={stores}
            errors={errors[index] ?? []}
            metrics={metrics}
            onChange={(patch) => update(index, patch)}
            onRemove={() => onChange(rows.filter((_, i) => i !== index))}
          />
          <div className="lg:sticky lg:top-3">
            <TriggerPreview templateId={templateId} row={row} stores={stores} metrics={metrics.list} />
          </div>
        </div>
      ))}

      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...rows, emptyTrigger()])}>
        <Plus className="h-4 w-4" />
        {t("triggers.add")}
      </Button>
    </div>
  );
}
