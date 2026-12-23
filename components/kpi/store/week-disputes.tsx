"use client";

import { useLocale, useTranslations } from "next-intl";
import { factsFor, PENALTY_LINE, readableKey } from "@/lib/kpi/disputes";
import { momentDay, points } from "@/lib/kpi/format";
import { cn } from "@/lib/utils";
import type { ScoreDispute, StoreKpiWeek } from "@/types/kpi.types";
import { DisputeFiles } from "../shared/dispute-files";
import { DisputeChip, KPI_TEXT, KpiCard, KpiCardHeader, useCategoryName } from "../shared/kpi-ui";

/** The week's disputes: what was asked on one side, what was answered on the other. */
export function WeekDisputes({ scored, canDispute, justSent }: { scored: StoreKpiWeek; canDispute: boolean; justSent: number | null }) {
  const t = useTranslations("kpi.store.disputes");
  return (
    <KpiCard aria-label={t("title")} data-guide-id="kpi-disputes">
      <KpiCardHeader title={t("title")} />
      {scored.disputes.length === 0 ? (
        <p className="px-4 py-6 text-pretty text-muted-foreground sm:px-5">{canDispute ? t("empty") : t("emptyReader")}</p>
      ) : (
        <ul>
          {scored.disputes.map((dispute) => (
            <DisputeItem key={dispute.id} dispute={dispute} week={scored} isNew={dispute.id === justSent} />
          ))}
        </ul>
      )}
    </KpiCard>
  );
}

function DisputeItem({ dispute, week, isNew }: { dispute: ScoreDispute; week: StoreKpiWeek; isNew: boolean }) {
  const t = useTranslations("kpi.store");
  const tDispute = useTranslations("kpi.dispute");
  const locale = useLocale();
  const categoryName = useCategoryName();
  const name = dispute.line === PENALTY_LINE ? t("penalty.title") : (factsFor(week, dispute.line)?.label ?? readableKey(dispute.line));
  const decidedOn = momentDay(dispute.decided_at, locale);

  return (
    <li
      className={cn(
        "flex flex-col gap-x-8 gap-y-3 border-b px-4 py-4 last:border-b-0 sm:px-5 @[720px]/kpi:flex-row",
        isNew && "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-2 motion-safe:duration-500",
      )}
    >
      <div className="flex min-w-0 flex-[3] flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <strong className="wrap-anywhere">{name}</strong>
          <span className="text-muted-foreground">{categoryName(dispute.category)}</span>
          <DisputeChip status={dispute.status} />
        </div>
        {/* Their own words, in whichever language they wrote. */}
        <p dir="auto" className="max-w-[75ch] whitespace-pre-line rtl:max-w-none wrap-anywhere">
          {dispute.reason}
        </p>
        <DisputeFiles files={dispute.files} className="mt-1" />
        <p className="text-xs text-muted-foreground">
          {tDispute("sent", { name: dispute.submitted_by ?? tDispute("somebody"), date: momentDay(dispute.submitted_at, locale) })}
        </p>
      </div>
      <div className="flex min-w-0 flex-[2] flex-col gap-1 border-t pt-3 @[720px]/kpi:border-t-0 @[720px]/kpi:pt-0">
        <p className="wrap-anywhere">
          {dispute.status === "approved" && (
            <strong className={KPI_TEXT.green}>
              {dispute.approved_percent === null ? tDispute("approved") : tDispute("approvedAt", { percent: points(dispute.approved_percent) })}
            </strong>
          )}
          {dispute.status === "rejected" && <strong>{tDispute("rejected")}</strong>}
          {dispute.status === "pending" && <span className="text-muted-foreground">{tDispute("notDecided")}</span>}
          {dispute.decision_note && <bdi className="whitespace-pre-line"> {dispute.decision_note}</bdi>}
        </p>
        {dispute.status !== "pending" && (dispute.decided_by || decidedOn) && (
          <p className="text-xs text-muted-foreground">{[dispute.decided_by, decidedOn].filter(Boolean).join(", ")}</p>
        )}
      </div>
    </li>
  );
}
