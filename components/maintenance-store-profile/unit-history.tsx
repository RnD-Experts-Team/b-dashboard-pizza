"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Info, Loader2, Wrench } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { LocalTimestamp } from "@/components/maintenance-tickets/local-timestamp";
import { PriorityBadge, StatusBadge } from "@/components/maintenance-tickets/ticket-chips";
import { useUnitCosts, useUnitIssues } from "@/lib/hooks/use-maintenance-store-profile";
import { formatMoney } from "@/lib/maintenance/money";
import type { EquipmentUnit, UnitIssue, UnitStay } from "@/types/maintenance-system";
import { LoadError } from "./states";

const DAY = "MMM d, yyyy";

/** The store the unit was at on the day the issue was reported. */
function storeOn(stays: UnitStay[], reportedAt: string, fallback: string): string {
  const day = reportedAt.slice(0, 10);
  return (
    stays.find((s) => (!s.fromDate || s.fromDate <= day) && (!s.toDate || day <= s.toDate))?.storeNumber ?? fallback
  );
}

/** Every issue of this unit, newest first. */
export function UnitHistory({ store, unit, showCosts }: { store: string; unit: EquipmentUnit; showCosts: boolean }) {
  const t = useTranslations("maintenanceSystem");
  const [openOnly, setOpenOnly] = useState(false);
  const { rows, total, hasMore, showMore, isLoading, error, retry } = useUnitIssues(store, unit.id, openOnly);
  const { costs, error: costsError, refresh: retryCosts } = useUnitCosts(store, unit.id, showCosts);
  const costOf = useMemo(() => new Map((costs?.byIssue ?? []).map((c) => [c.ticketIssueId, c.total])), [costs]);
  const linked = unit.linkedIssues.length > 0;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-lg font-semibold">
          {t("storeProfile.history")}
          {total != null && <span className="ms-1.5 text-sm font-normal text-muted-foreground tabular-nums">({total})</span>}
        </h2>
        <div className="flex items-center gap-2">
          <Switch id="history-open-only" checked={openOnly} onCheckedChange={setOpenOnly} />
          <label htmlFor="history-open-only" className="text-sm">{t("storeProfile.openOnly")}</label>
        </div>
      </div>

      {unit.sharedWith.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t("storeProfile.shared", { names: unit.sharedWith.map((u) => u.name).join(", "), count: unit.sharedWith.length })}
        </p>
      )}

      {!linked && (
        <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
          {t("storeProfile.noLinked", { type: unit.type.name })}
        </p>
      )}

      {showCosts && costs && (
        <p className="text-sm">
          {t("storeProfile.totalCost")} <span className="font-semibold tabular-nums">{formatMoney(costs.total)}</span>
        </p>
      )}
      {showCosts && costsError && <LoadError message={costsError.message} onRetry={() => void retryCosts()} />}
      {error && <LoadError message={error.message} onRetry={() => void retry()} />}

      {rows.length > 0 && (
        <ol className="divide-y rounded-xl border bg-card shadow-sm">
          {rows.map((row) => (
            <IssueRow
              key={row.ticketIssueId}
              row={row}
              store={storeOn(unit.stays, row.reportedAt, store)}
              cost={showCosts && costs ? (costOf.get(row.ticketIssueId) ?? null) : null}
            />
          ))}
        </ol>
      )}

      {!isLoading && !error && rows.length === 0 && linked && (
        <p className="text-sm text-muted-foreground">{t(openOnly ? "storeProfile.noOpenHistory" : "storeProfile.noHistory")}</p>
      )}

      {isLoading && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t("common.loading")}
        </p>
      )}

      {hasMore && !isLoading && !error && (
        <Button variant="outline" size="sm" onClick={showMore}>{t("storeProfile.showMore")}</Button>
      )}
    </section>
  );
}

function IssueRow({ row, store, cost }: { row: UnitIssue; store: string; cost: string | null }) {
  const t = useTranslations("maintenanceSystem.storeProfile");
  const params = useParams();
  const locale = (params?.locale as string) ?? "en";

  return (
    <li className="space-y-1.5 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{row.title}</span>
        <StatusBadge status={row.status.value} label={row.status.label} size="sm" />
        <PriorityBadge priority={row.priority.value} label={row.priority.label} size="sm" />
        {cost != null && <span className="ms-auto font-semibold tabular-nums">{formatMoney(cost)}</span>}
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <LocalTimestamp iso={row.reportedAt} pattern={DAY} showZone={false} />
        {row.closedAt && (
          <span>
            {t("closedOn")} <LocalTimestamp iso={row.closedAt} pattern={DAY} showZone={false} />
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <Wrench className="h-3 w-3" aria-hidden="true" />
          {row.technicians.length ? row.technicians.map((p) => p.name).join(", ") : t("noTechnician")}
        </span>
      </p>
      {row.description && <p className="break-words">{row.description}</p>}
      {row.workPerformed && (
        <p className="break-words">
          <span className="font-medium">{t("whatWasDone")} </span>
          {row.workPerformed}
        </p>
      )}
      <Link
        href={`/${locale}/dashboard/maintenance-tickets/${row.ticketId}?store=${encodeURIComponent(store)}`}
        className="inline-block font-medium text-primary hover:underline"
      >
        {t("openTicket", { id: row.ticketId })}
      </Link>
    </li>
  );
}
