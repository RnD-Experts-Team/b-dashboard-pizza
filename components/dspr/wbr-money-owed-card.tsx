"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { HandCoins } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { MoneyOwedRow } from "@/types/business-reports.types";
import { MoneyOwedBadge, moneyOwedAmount, moneyOwedDecidedText } from "@/components/shared/money-owed";
import { fmt$2, fmtDate, WbrCardSkeleton } from "./wbr-format";
import { WbrDetailDialog, DetailField } from "./wbr-detail-dialog";

export function WbrMoneyOwedCard({
  data,
  isLoading,
  className,
}: {
  data?: MoneyOwedRow[] | null;
  isLoading?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (isLoading) return <WbrCardSkeleton className={className} />;
  // No data (failed, or no access to the report for this store): the card stays out, as before.
  if (!data) return null;

  const empty = data.length === 0;

  return (
    <>
      <Card
        onClick={() => !empty && setOpen(true)}
        className={cn(
          "flex h-[280px] flex-col gap-0 py-1.5 transition-shadow bg-linear-to-r from-lime-50 via-lime-100 to-lime-200 dark:from-lime-950/20 dark:via-lime-900/40 dark:to-lime-800/50",
          !empty && "cursor-pointer hover:shadow-md",
          className,
        )}
      >
        <CardHeader className="shrink-0 px-3 pb-1">
          <CardTitle className="flex items-center gap-1 text-[11px] font-semibold">
            <div className="rounded bg-lime-500/15 p-0.5 dark:bg-lime-600/20">
              <HandCoins className="h-3 w-3 text-lime-600" />
            </div>
            Weekly Money Owed
            <Badge
              variant="secondary"
              className={cn(
                "ml-auto h-4 px-1.5 py-0 text-[10px]",
                data.length > 0
                  ? "bg-lime-500/15 text-lime-700 dark:text-lime-400"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {data.length}
            </Badge>
          </CardTitle>
        </CardHeader>

        <CardContent className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-2">
          {empty ? (
            <p className="py-2 text-[11px] text-muted-foreground">
              No reimbursements this week.
            </p>
          ) : (
            data.map((m) => (
              <div key={m.id} className="rounded-md bg-background/40 px-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold">
                    {m.employee_full_name || "—"}
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums">
                    {fmt$2(moneyOwedAmount(m))}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-muted-foreground">
                    {[m.expense_date ? fmtDate(m.expense_date) : null, m.type].filter(Boolean).join(" · ")}
                  </span>
                  <MoneyOwedBadge m={m} />
                </div>
                {m.expense_description && (
                  <p className="line-clamp-1 text-[11px] text-muted-foreground">
                    {m.expense_description}
                  </p>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <WbrDetailDialog
        open={open}
        onOpenChange={setOpen}
        title="Money Owed"
        badgeText={`${data.length} report${data.length === 1 ? "" : "s"}`}
      >
        <div className="space-y-3">
          {data.map((m) => (
            <div
              key={m.id}
              className="space-y-2 rounded-lg border bg-background/40 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">
                  {m.employee_full_name || "—"}
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {fmt$2(moneyOwedAmount(m))}
                </span>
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
    </>
  );
}
