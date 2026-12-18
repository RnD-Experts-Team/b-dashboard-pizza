"use client";

import { anyOfRoles } from "@/lib/perfect-day/roles";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { MoneyOwedRow } from "@/types/business-reports.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Money owed (the Perfect Day "Money owed" reports, read through Data):    */
/*  one approval per report, shared by the Business Reports, Dashboard V1    */
/*  and DSPR cards so they read the same.                                    */
/* ────────────────────────────────────────────────────────────────────────── */

/** Where a report stands: decided either way, waiting for its OK, or filed without needing one. */
export type MoneyOwedDecision = "approved" | "rejected" | "waiting" | "none";

const DECISION_LABEL: Record<MoneyOwedDecision, string> = {
  approved: "Approved",
  rejected: "Rejected",
  waiting: "Waiting",
  none: "No OK needed",
};

const DECISION_CLASS: Record<MoneyOwedDecision, string> = {
  approved: "bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400",
  rejected: "bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400",
  waiting: "bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400",
  none: "bg-muted text-muted-foreground",
};

const BY_STATUS: Record<string, MoneyOwedDecision> = { approved: "approved", rejected: "rejected", pending: "waiting" };

export const moneyOwedDecision = (m: MoneyOwedRow): MoneyOwedDecision => (m.approval ? (BY_STATUS[m.approval.status] ?? "waiting") : "none");

export const moneyOwedDecisionLabel = (m: MoneyOwedRow): string => DECISION_LABEL[moneyOwedDecision(m)];

export const moneyOwedAmount = (m: MoneyOwedRow): number => Number(m.expenses_amount) || 0;

export const moneyOwedCount = (rows: MoneyOwedRow[], decision: MoneyOwedDecision): number => rows.filter((m) => moneyOwedDecision(m) === decision).length;

/** "Lina Haddad · Dec 17", or "Waits for Upper MGMT"; `fmtDate` formats the day the way the card's family does. */
export function moneyOwedDecidedText(m: MoneyOwedRow, fmtDate: (iso: string) => string, none = "—"): string {
  const approval = m.approval;
  if (!approval) return none;
  // Any one of the roles decides: "Waits for Upper MGMT or Schedule Specialist".
  if (approval.status === "pending") return approval.roles?.length ? `Waits for ${anyOfRoles(approval.roles, "en")}` : none;
  return [approval.decided_by, approval.decided_at ? fmtDate(approval.decided_at) : null].filter(Boolean).join(" · ") || none;
}

export function MoneyOwedBadge({ m, large = false }: { m: MoneyOwedRow; large?: boolean }) {
  const decision = moneyOwedDecision(m);
  return (
    <Badge variant="secondary" className={cn(large ? "px-2 py-0.5 text-xs" : "h-4 px-1.5 py-0 text-[10px]", DECISION_CLASS[decision])}>
      {DECISION_LABEL[decision]}
    </Badge>
  );
}
