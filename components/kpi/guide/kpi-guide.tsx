"use client";

import { useCallback, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { HelpCircle } from "lucide-react";
import { PageGuide, type GuideStep } from "@/components/shared/page-guide";
import type { KpiTab } from "../management/context";
import { HeaderButton } from "../shared/header-button";

export interface KpiGuideEntry {
  step: GuideStep;
  /** The tab this step is about: the tour opens it by itself. */
  tab?: KpiTab;
}

const isOnPage = ({ step }: KpiGuideEntry) => step.noHighlight || document.querySelector(`[data-guide-id="${step.id}"]`) !== null;

/**
 * The page guide button and the tour behind it. Steps whose part of the page isn't
 * there right now (a week still running has no breakdown) are left out, and the
 * tab somebody was on comes back when the tour ends.
 *
 * Keep the entries in step with the page: every new part of a KPI page gets a
 * `data-guide-id` and a step in the same change.
 */
export function KpiGuide({
  entries,
  tab,
  onTab,
}: {
  entries: KpiGuideEntry[];
  tab?: KpiTab;
  onTab?: (tab: KpiTab) => void;
}) {
  const t = useTranslations("kpi.guide");
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<KpiGuideEntry[]>([]);
  const cameFrom = useRef<KpiTab | undefined>(undefined);

  const start = () => {
    cameFrom.current = tab;
    // A step that opens its own tab can't be on the page yet, so it always stays.
    setShown(entries.filter((entry) => entry.tab !== undefined || isOnPage(entry)));
    setOpen(true);
  };

  const onStepChange = useCallback(
    (_step: GuideStep, index: number) => {
      const wanted = shown[index]?.tab;
      if (wanted) onTab?.(wanted);
    },
    [shown, onTab],
  );

  const close = useCallback(() => {
    setOpen(false);
    if (cameFrom.current) onTab?.(cameFrom.current);
    cameFrom.current = undefined;
  }, [onTab]);

  return (
    <>
      <HeaderButton label={t("open")} onClick={start}>
        <HelpCircle aria-hidden />
      </HeaderButton>
      {shown.length > 0 && <PageGuide steps={shown.map((entry) => entry.step)} isOpen={open} onClose={close} onStepChange={onStepChange} />}
    </>
  );
}
