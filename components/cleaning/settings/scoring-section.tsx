"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { ChartCompletionRule } from "@/types/cleaning.types";
import { formatScorePct } from "../cleaning-ui";
import { SectionIntro } from "./settings-fields";
import type { SectionProps } from "./settings-types";

/**
 * Purely illustrative numbers for the live example below — never used to
 * score a real evaluation, chosen unequal on purpose so moving the slider
 * visibly changes the example.
 */
const EXAMPLE_ITEM_SCORE = 85;
const EXAMPLE_CHART_SCORE = 60;

/**
 * Score split + the chart completion lock — unchanged from the original
 * "Scoring settings" dialog, now one tab among four.
 *
 * Deliberately our own copy for the formula, not the server's raw `explain` text
 * — that still describes the legacy "excel" formula this dialog no longer offers.
 *
 * `items_share`/`chart_share` are edited as ONE slider so an unbalanced pair
 * (e.g. 60/60) can never be expressed client-side; the server's exact-100 check
 * is only the backstop. The numeric threshold stays DISABLED rather than hidden
 * whenever it's irrelevant, so it's still discoverable.
 */
export function ScoringSection({
  draft,
  set,
  fieldError,
  disabled,
  explain,
}: SectionProps & { explain: Record<string, string> }) {
  const t = useTranslations("cleaningChart.settingsDialog");
  const chartShare = 100 - draft.itemsShare;
  const examplePreview =
    (EXAMPLE_ITEM_SCORE * draft.itemsShare + EXAMPLE_CHART_SCORE * chartShare) / 100;
  const thresholdError = fieldError("completionThreshold");

  return (
    <div className="space-y-6">
      <SectionIntro>{t("scoringIntro")}</SectionIntro>
      <p className="text-xs text-muted-foreground">{t("formulaAverageHint")}</p>

      {/* Items / Chart split */}
      <div className="space-y-3 border-t pt-5">
        <Label className="text-sm font-semibold">{t("sharesLabel")}</Label>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border bg-muted/30 p-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t("sharesItemsEnd")}
            </p>
            <p className="text-xl font-bold tabular-nums">{draft.itemsShare}%</p>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t("sharesChartEnd")}
            </p>
            <p className="text-xl font-bold tabular-nums">{chartShare}%</p>
          </div>
        </div>

        <Slider
          value={[draft.itemsShare]}
          onValueChange={([v]) => set("itemsShare", v)}
          min={0}
          max={100}
          step={1}
          disabled={disabled}
          aria-label={t("sharesLabel")}
        />

        {(explain.items_share || explain.chart_share) && (
          <p className="text-xs text-muted-foreground">
            {explain.items_share ?? explain.chart_share}
          </p>
        )}

        {/* Live example — makes the abstract percentage tangible. Purely
            illustrative arithmetic, never a real score. */}
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs">
          <p className="font-medium text-foreground">{t("previewTitle")}</p>
          <p className="mt-1 text-muted-foreground">
            {t("previewBody", {
              itemScore: EXAMPLE_ITEM_SCORE,
              chartScore: EXAMPLE_CHART_SCORE,
              result: formatScorePct(examplePreview),
            })}
          </p>
        </div>
      </div>

      {/* Chart completion lock */}
      <div className="space-y-3 border-t pt-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label htmlFor="cs-requires-completion" className="text-sm font-semibold">
              {t("requiresCompletionLabel")}
            </Label>
            <p className="text-xs text-muted-foreground">{t("requiresCompletionHint")}</p>
          </div>
          <Switch
            id="cs-requires-completion"
            checked={draft.chartRequiresCompletion}
            onCheckedChange={(v) => set("chartRequiresCompletion", v)}
            disabled={disabled}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">{t("completionRuleLabel")}</Label>
          <Select
            value={draft.completionRule}
            onValueChange={(v) => set("completionRule", v as ChartCompletionRule)}
            disabled={disabled || !draft.chartRequiresCompletion}
          >
            <SelectTrigger className="h-9" aria-label={t("completionRuleLabel")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any">{t("completionRule.any")}</SelectItem>
              <SelectItem value="all">{t("completionRule.all")}</SelectItem>
              <SelectItem value="threshold">{t("completionRule.threshold")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="completion-threshold" className="text-xs">
            {t("completionThresholdLabel")}
          </Label>
          <Input
            id="completion-threshold"
            type="text"
            inputMode="numeric"
            value={draft.completionThreshold}
            onChange={(e) => set("completionThreshold", e.target.value)}
            disabled={
              disabled || !draft.chartRequiresCompletion || draft.completionRule !== "threshold"
            }
            aria-invalid={thresholdError ? true : undefined}
            className="h-9 w-24 tabular-nums"
          />
          {thresholdError && <p className="text-xs text-destructive">{thresholdError}</p>}
        </div>

        {explain.chart_requires_completion && (
          <p className="text-xs text-muted-foreground">{explain.chart_requires_completion}</p>
        )}
      </div>
    </div>
  );
}
