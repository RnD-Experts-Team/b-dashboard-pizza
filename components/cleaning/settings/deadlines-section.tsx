"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { ConsequenceNote, SectionIntro, SwitchRow } from "./settings-fields";
import type { SectionProps } from "./settings-types";

/**
 * Task deadlines (Dec 2026 guide §5-6): whether the feature is on, the time a
 * new task starts with, and whether finishing late still earns the task's weight.
 */
export function DeadlinesSection({ draft, set, fieldError, disabled }: SectionProps) {
  const t = useTranslations("cleaningChart.settingsDialog.deadlines");
  const timeError = fieldError("taskDefaultDueTime");

  return (
    <div className="space-y-5">
      <SectionIntro>{t("intro")}</SectionIntro>

      <SwitchRow
        id="cs-due-enabled"
        label={t("enabled.label")}
        hint={t("enabled.hint")}
        checked={draft.taskDueTimeEnabled}
        onChange={(v) => set("taskDueTimeEnabled", v)}
        disabled={disabled}
      />

      <div className="space-y-1.5">
        <Label htmlFor="cs-default-time">{t("defaultTime.label")}</Label>
        <div className="flex items-center gap-2">
          <Input
            id="cs-default-time"
            type="time"
            value={draft.taskDefaultDueTime}
            onChange={(e) => set("taskDefaultDueTime", e.target.value)}
            disabled={disabled || !draft.taskDueTimeEnabled}
            aria-invalid={timeError ? true : undefined}
            className={cn("h-9 w-32 tabular-nums", timeError && "border-destructive")}
          />
          {draft.taskDefaultDueTime !== "" && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => set("taskDefaultDueTime", "")}
              disabled={disabled || !draft.taskDueTimeEnabled}
            >
              {t("clearTime")}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t("defaultTime.hint")}</p>
        {timeError && <p className="text-xs text-destructive">{timeError}</p>}
      </div>

      <div className="space-y-3">
        <SwitchRow
          id="cs-late-counts"
          label={t("lateCountsAsDone.label")}
          hint={t("lateCountsAsDone.hint")}
          checked={draft.taskLateCountsAsDone}
          onChange={(v) => set("taskLateCountsAsDone", v)}
          disabled={disabled}
        />
        {/* Changes the scores stores see — warn when it is switched OFF. */}
        {!draft.taskLateCountsAsDone && (
          <ConsequenceNote title={t("lateWarningTitle")}>{t("lateWarning")}</ConsequenceNote>
        )}
      </div>

      <p className="text-xs text-muted-foreground">{t("neverRetroactive")}</p>
    </div>
  );
}
