"use client";

import { useState } from "react";
import { HandCoins } from "lucide-react";
import type { MoneyOwedRow } from "@/types/business-reports.types";
import { MoneyOwedBadge, moneyOwedAmount, moneyOwedCount, moneyOwedDecidedText } from "@/components/shared/money-owed";
import { fmt$2, fmtDate, WbrCardSkeleton } from "@/components/dspr/wbr-format";
import { V1Card } from "@/components/dashboard-v1/v1-card";
import { V1Metric, V1MetricGrid, V1Empty } from "@/components/dashboard-v1/v1-ui";
import { WbrDetailDialog, DetailField } from "@/components/dspr/wbr-detail-dialog";

/* ──────────────────────────────────────────────────────────────────────────
 *  V1MoneyOwedCard — the store's Money owed reports of the week (Perfect Day,
 *  through Data). Body: count + total + waiting tiles and a compact list
 *  (employee, amount, approval). Expand: every report with its type, why,
 *  who decided and the reason. Mirrors wbr-money-owed-card.
 * ────────────────────────────────────────────────────────────────────────── */

export function V1MoneyOwedCard({
  data,
  isLoading,
  forbidden = false,
  span,
  className,
}: {
  data?: MoneyOwedRow[] | null;
  isLoading?: boolean;
  /** The viewer may not read the report for this store. */
  forbidden?: boolean;
  span?: 1 | 2 | 3;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  if (isLoading)
    return (
      <div className={["col-span-1 md:col-span-1 lg:col-span-2", className].filter(Boolean).join(" ")}>
        <WbrCardSkeleton />
      </div>
    );
  if (!data)
    return (
      <V1Card title="Money Owed" category="finance" period="W" span={span} className={className}>
        <V1Empty>{forbidden ? "You don't have access to money owed for this store." : "No data available for this period."}</V1Empty>
      </V1Card>
    );

  const empty = data.length === 0;
  const totalAmount = data.reduce((sum, m) => sum + moneyOwedAmount(m), 0);
  const waiting = moneyOwedCount(data, "waiting");

  return (
    <V1Card
      title="Money Owed"
      category="finance"
      period="W"
      span={span}
      className={className}
      headerNote={`${data.length} report${data.length === 1 ? "" : "s"}`}
      onExpand={empty ? undefined : () => setOpen(true)}
    >
      {empty ? (
        <V1Empty icon={HandCoins}>No money owed this week.</V1Empty>
      ) : (
        <div className="space-y-2">
          <V1MetricGrid cols={3}>
            <V1Metric label="Reports" value={data.length} size="sm" />
            <V1Metric label="Total Owed" value={fmt$2(totalAmount)} accent="text-rose-600 dark:text-rose-400" size="sm" />
            <V1Metric label="Waiting" value={waiting} accent={waiting > 0 ? "text-amber-700 dark:text-amber-400" : undefined} size="sm" />
          </V1MetricGrid>

          <div className="space-y-1.5">
            {data.map((m) => (
              <div key={m.id} className="border-b border-border/40 pb-1.5 last:border-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-medium">
                    {m.employee_full_name || "—"}
                    {m.type && <span className="ms-1.5 text-[10px] font-normal text-muted-foreground">{m.type}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold tabular-nums">
                    {fmt$2(moneyOwedAmount(m))}
                    <MoneyOwedBadge m={m} />
                  </span>
                </div>
                {(m.expense_description || m.approval?.reason) && (
                  <p className="line-clamp-1 text-[10px] text-muted-foreground">
                    {m.approval?.status === "rejected" && m.approval.reason ? `Rejected: ${m.approval.reason}` : m.expense_description}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      <WbrDetailDialog open={open} onOpenChange={setOpen} title="Money Owed" badgeText={`${data.length} report${data.length === 1 ? "" : "s"}`}>
        <div className="space-y-3">
          {data.map((m) => (
            <div key={m.id} className="space-y-2 rounded-lg border bg-background/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{m.employee_full_name || "—"}</span>
                <span className="text-sm font-semibold tabular-nums">{fmt$2(moneyOwedAmount(m))}</span>
              </div>
              <div className="space-y-1.5">
                <DetailField label="Date" value={m.expense_date ? fmtDate(m.expense_date) : null} />
                <DetailField label="Type" value={m.type} />
                <DetailField label="Approval" value={<MoneyOwedBadge m={m} />} />
                <DetailField label="Decided by" value={moneyOwedDecidedText(m, fmtDate)} />
                <DetailField label="Reported by" value={m.reported_by} />
                <DetailField label="Why" value={m.expense_description} wrap />
                <DetailField label="Reason" value={m.approval?.reason ?? null} wrap />
                <DetailField label="Note" value={m.note} wrap />
              </div>
            </div>
          ))}
        </div>
      </WbrDetailDialog>
    </V1Card>
  );
}
