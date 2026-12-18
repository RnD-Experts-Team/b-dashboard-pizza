"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { StepCard } from "@/components/perfect-day/step-card";
import { useAuthStore } from "@/lib/auth/auth.store";
import type { StepSaveResponse } from "@/types/perfect-day.types";
import type { StepForm } from "./model";
import { buildPreviewStep, previewEmployees, type PreviewSamples } from "./step-preview-model";

const noop = (): void => undefined;
/** The preview never saves; a save that is asked for anyway never answers. */
const neverSaves = (): Promise<StepSaveResponse> => new Promise<StepSaveResponse>(noop);
/** The store number shown when the user has no store list yet. */
const FALLBACK_STORE = "101";
/** How many sample row names the translations carry. */
const SAMPLE_ROW_KEYS = ["row1", "row2", "row3", "row4"] as const;

interface Props {
  step: StepForm;
  /** Position of the step in the template (0-based). */
  index: number;
}

/**
 * "What the manager sees": the store's own step card, as it reads for this step, with a sample answer.
 * It is the real component; the wrapper is `inert` so nothing in it can be pressed or typed into,
 * and no callback does anything. Every value in it is a sample.
 */
export function StepPreview({ step, index }: Props) {
  const t = useTranslations("perfectDayAdmin.steps");
  const firstStore = useAuthStore((s) => s.overviewStores?.[0]?.storeId);
  // Fixed once, so the sample time on the card does not tick with every key typed.
  const [now] = useState(() => new Date());

  const samples: PreviewSamples = {
    untitled: t("untitled"),
    text: t("sample.text"),
    employee: t("sample.employee"),
    store: firstStore || FALLBACK_STORE,
    shiftEmployee: t("sample.employee"),
    shiftPosition: t("sample.position"),
    rows: SAMPLE_ROW_KEYS.map((key) => t(`sample.${key}`)),
    rowName: (n) => t("sample.rowN", { n }),
    choiceName: (n) => t("sample.choiceN", { n }),
  };
  const previewStep = buildPreviewStep(step, index, samples, now);
  const employees = previewEmployees(samples);
  // The card keeps its own draft of the answer, so a changed step is a fresh card.
  const cardKey = JSON.stringify(previewStep);

  return (
    <aside aria-label={t("previewTitle")} className="flex min-w-0 flex-col gap-1.5 lg:sticky lg:top-4 lg:self-start">
      <p className="text-xs font-semibold text-muted-foreground">{t("previewTitle")}</p>
      <div inert className="select-none overflow-hidden rounded-lg border border-border bg-card">
        <ul>
          <StepCard
            key={cardKey}
            step={previewStep}
            index={index}
            readOnly={false}
            open
            onToggle={noop}
            refused={null}
            employees={employees}
            onSave={neverSaves}
            onStepComplete={noop}
            registerFlush={noop}
            onOpenTask={noop}
            onShowHistory={noop}
          />
        </ul>
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">{t("previewNote")}</p>
    </aside>
  );
}
