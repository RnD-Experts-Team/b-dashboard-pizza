"use client";

import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { KpiNotice } from "./kpi-ui";

/**
 * Hiring didn't answer, so the scores below use an estimated labor. People are paid
 * on these numbers: every screen that shows scores says so, above them.
 */
export function EstimateNotice({ className }: { className?: string }) {
  const t = useTranslations("kpi.estimate");
  return (
    <KpiNotice tone="warning" icon={TriangleAlert} role="status" className={className}>
      <strong>{t("title")}</strong> {t("body")}
    </KpiNotice>
  );
}
