"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { TONES } from "@/lib/perfect-day/palette";
import { buildSentence, type Translate } from "@/lib/perfect-day/trigger-sentence";
import { DAMASCUS_ZONE, formatClock, formatDate } from "@/lib/perfect-day/trigger-time";
import { formWarnings, wordServerWarning, type WarningText } from "@/lib/perfect-day/trigger-warnings";
import { cn } from "@/lib/utils";
import { useLimitWords } from "@/components/perfect-day/use-limit-words";
import type { TriggerMetric, TriggerPreview as PreviewData } from "@/types/perfect-day-admin.types";
import { isLimitTrigger, type TriggerForm } from "./model";
import { LimitHistory } from "./trigger-limit-history";
import type { StoreOption } from "./store-multi-select";
import { CONTROL_CLASS, PlainSelect } from "./trigger-fields";
import { useTriggerPreview } from "./trigger-preview-data";
import { TriggerTimeline } from "./trigger-timeline";

const ARABIC = "ar";
const SKELETON_LINES = 3;

interface Props {
  /** The saved template's id; null while it is unsaved (nothing to ask the server about). */
  templateId: number | null;
  row: TriggerForm;
  stores: StoreOption[];
  /** The metric catalog: a pos_limit trigger words its condition and its last 7 days with it. */
  metrics: TriggerMetric[];
}

/** "What this trigger does": the plain sentence, a two-day line, the next five times and what to check. */
export function TriggerPreview({ templateId, row, stores, metrics }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const locale = useLocale();
  const [picked, setPicked] = useState("");
  const storeId = row.store_ids.includes(picked) ? picked : (row.store_ids[0] ?? null);
  const { blocked, data, error, loading } = useTriggerPreview(templateId, row, storeId);
  const translate: Translate = (key, values) => t(key, values);

  const storeOptions = row.store_ids.map((id) => ({ value: id, label: `${stores.find((s) => s.id === id)?.name ?? id} (${id})` }));
  const serverWarnings = data ? data.warnings.map((w) => wordServerWarning(w, { row, preview: data, locale, t: translate })) : [];
  const warnings = [...formWarnings(row, translate), ...serverWarnings];

  return (
    <aside aria-label={t("triggerPreview.title")} className="min-w-0 space-y-2.5">
      <section className={cn("space-y-2 rounded-xl border bg-card px-3.5 pb-3 pt-2.5", TONES.next.frame, TONES.next.wash)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">{t("triggerPreview.title")}</h4>
          {storeOptions.length > 0 && (
            <PlainSelect
              id={`pd-preview-store-${row.key}`}
              label={t("triggerPreview.store")}
              value={storeId ?? ""}
              onChange={setPicked}
              options={storeOptions}
              className={cn(CONTROL_CLASS, "max-w-56")}
            />
          )}
        </div>

        <div aria-live="polite" className="space-y-2">
          {blocked === "save" && <Note>{t("triggerPreview.saveFirst")}</Note>}
          {blocked === "store" && <Note>{t("triggerPreview.pickStore")}</Note>}
          {blocked === "fields" && <Note>{t("triggerPreview.finishFields")}</Note>}
          {blocked === null && loading && !data && <PreviewSkeleton />}
          {blocked === null && error && (
            <p role="alert" className="text-xs text-destructive">
              {t("triggerPreview.failed", { message: error })}
            </p>
          )}
          {blocked === null && data && <PreviewBody data={data} row={row} metrics={metrics} dimmed={loading} />}
        </div>
      </section>

      <WarningBox warnings={warnings} allGood={blocked === null && data !== null && !loading && warnings.length === 0} />
    </aside>
  );
}

function Note({ children }: { children: string }) {
  return <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>;
}

function PreviewSkeleton() {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: SKELETON_LINES }).map((_, i) => (
        <Skeleton key={i} className="h-5 w-full" />
      ))}
    </div>
  );
}

interface BodyProps {
  data: PreviewData;
  row: TriggerForm;
  metrics: TriggerMetric[];
  /** A newer answer is on its way: this one is drawn faded. */
  dimmed: boolean;
}

function PreviewBody({ data, row, metrics, dimmed }: BodyProps) {
  const t = useTranslations("perfectDayAdmin");
  const locale = useLocale();
  const zone = data.store.timezone;
  const first = data.occurrences[0] ?? null;
  const translate: Translate = (key, values) => t(key, values);
  const limitWords = useLimitWords();
  const metric = isLimitTrigger(row) ? (metrics.find((m) => m.key === row.metric) ?? null) : null;
  const limit = metric
    ? t("triggerPreview.sentence.limit", { condition: limitWords.condition(limitWords.metricName(metric.key, metric.label), row.comparison, row.limit_value, metric.unit) })
    : null;
  const sentence = buildSentence({ row, first, zone, locale, t: translate, limit }) ?? data.sentence;
  // The server words what a trigger depends on in English only: Arabic readers get the type's own "needs" line.
  const dependsOn = data.depends_on && (locale === ARABIC ? t(`triggers.types.${row.type}.needs`) : data.depends_on.source);

  return (
    <div className={cn("space-y-2.5 transition-opacity", dimmed && "opacity-60")}>
      <p className="text-sm font-medium leading-relaxed text-sky-950 dark:text-sky-100">{sentence}</p>

      {first && <TriggerTimeline occurrence={first} zone={zone} />}

      {metric && data.limit_history && (
        <LimitHistory history={data.limit_history} storeName={data.store.name || data.store.store_id} unit={metric.unit} />
      )}

      {data.occurrences.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full border-separate border-spacing-0 text-xs tabular-nums">
            <caption className="sr-only">{t("triggerPreview.tableCaption", { store: data.store.name || data.store.store_id })}</caption>
            <thead>
              <tr className="text-[11px] text-muted-foreground">
                {(["day", "shows", "due", "damascus", "late"] as const).map((col) => (
                  <th key={col} scope="col" className="border-b px-2 py-1 text-start font-semibold">
                    {t(`triggerPreview.table.${col}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.occurrences.map((o) => (
                <tr key={`${o.business_date}-${o.due.utc}-${o.subject ?? ""}`}>
                  <th scope="row" className="border-b border-border/50 px-2 py-1.5 text-start font-semibold">
                    {formatDate(o.business_date, locale)}
                    {o.subject && <span className="block font-normal text-muted-foreground">{o.subject}</span>}
                  </th>
                  <td className="border-b border-border/50 px-2 py-1.5">{formatClock(o.appears.utc, zone, locale)}</td>
                  <td className="border-b border-border/50 px-2 py-1.5 font-semibold">{formatClock(o.due.utc, zone, locale)}</td>
                  <td className="border-b border-border/50 px-2 py-1.5">{formatClock(o.due.utc, DAMASCUS_ZONE, locale)}</td>
                  <td className="border-b border-border/50 px-2 py-1.5">{o.late ? formatClock(o.late.utc, zone, locale) : t("triggerPreview.never")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Note>{t("triggerPreview.noRows")}</Note>
      )}

      {data.depends_on && (
        <div className="space-y-1 text-xs leading-relaxed text-muted-foreground">
          <p>
            <b className="text-foreground/80">{t("triggerPreview.dependsOn")}</b> {dependsOn}
          </p>
          {data.depends_on.examples.length > 0 && (
            <ul className="list-disc space-y-0.5 ps-4">
              {data.depends_on.examples.map((example) => (
                <li key={example}>{example}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function WarningBox({ warnings, allGood }: { warnings: WarningText[]; allGood: boolean }) {
  const t = useTranslations("perfectDayAdmin");
  if (warnings.length === 0) {
    return allGood ? <p className={cn("px-1 text-xs", TONES.done.text)}>{t("triggerPreview.allGood")}</p> : null;
  }
  return (
    <section
      aria-label={t("triggerPreview.warningsTitle")}
      className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 dark:border-amber-500/30 dark:bg-amber-950/25"
    >
      {warnings.map((w) => (
        <div key={w.key} className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            <b className="text-amber-950 dark:text-amber-100">{w.what}</b>
            {w.why && ` ${w.why}`}
            {w.fix && (
              <>
                {" "}
                <b className="text-amber-950 dark:text-amber-100">{t("triggerPreview.fix")}</b> {w.fix}
              </>
            )}
          </p>
        </div>
      ))}
    </section>
  );
}
