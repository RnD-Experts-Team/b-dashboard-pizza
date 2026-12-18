"use client";

import { useMemo, useState } from "react";
import { HandCoins } from "lucide-react";
import { MoneyOwedBadge, moneyOwedAmount, moneyOwedCount, moneyOwedDecidedText, moneyOwedDecisionLabel } from "@/components/shared/money-owed";
import { V1Card } from "@/components/dashboard-v1/v1-card";
import { V1Empty, V1Metric, V1MetricGrid } from "@/components/dashboard-v1/v1-ui";
import type { PagedColumn } from "@/components/business-reports/paged-table";
import { useReport } from "@/components/business-reports/report-context";
import { compareText, fmt$2, fmt$Compact, fmtDate } from "@/components/business-reports/report-format";
import type { MoneyOwedRow, MoneyOwedSection } from "@/types/business-reports.types";
import { CARD_LIST_LIMIT, Money, NO_VALUE, plural } from "@/components/business-reports/cards/operations/br-shared";
import { DetailItem, RecordsDialog, type HooksStore, type RecordStore } from "@/components/business-reports/cards/quality/br-records";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Money owed: the Perfect Day "Money owed" reports (Data), across the       */
/*  loaded stores. One approval per report (approved, rejected, waiting),     */
/*  who decided and why, in place of the old form's Group Mgr / BI answers.   */
/* ────────────────────────────────────────────────────────────────────────── */

type MoneyOwed = MoneyOwedRow & HooksStore;

const amountOf = moneyOwedAmount;
const dateOf = (m: MoneyOwedRow) => m.expense_date;
const sumOf = (rows: MoneyOwedRow[]) => rows.reduce((s, m) => s + amountOf(m), 0);
const countOf = moneyOwedCount;
const DecisionBadge = MoneyOwedBadge;
const decidedText = (m: MoneyOwedRow): string => moneyOwedDecidedText(m, fmtDate, NO_VALUE);

const COLUMNS: PagedColumn<MoneyOwed>[] = [
  { key: "date", header: "Date", sortValue: dateOf, render: (m) => (m.expense_date ? fmtDate(m.expense_date) : NO_VALUE), className: "whitespace-nowrap" },
  { key: "store", header: "Store", sortValue: (m) => m.storeDisplay, render: (m) => m.storeDisplay },
  { key: "employee", header: "Employee", sortValue: (m) => m.employee_full_name ?? "", render: (m) => m.employee_full_name || NO_VALUE },
  { key: "type", header: "Type", sortValue: (m) => m.type ?? "", render: (m) => m.type || NO_VALUE },
  {
    key: "why",
    header: "Why",
    render: (m) => <span className="line-clamp-2 min-w-[200px] whitespace-normal">{m.expense_description || NO_VALUE}</span>,
  },
  { key: "amount", header: "Amount", numeric: true, sortValue: amountOf, render: (m) => fmt$2(amountOf(m)) },
  { key: "approval", header: "Approval", sortValue: moneyOwedDecisionLabel, render: (m) => <DecisionBadge m={m} large /> },
  { key: "decided", header: "Decided by", render: (m) => <span className="whitespace-nowrap text-muted-foreground">{decidedText(m)}</span> },
];

const STORE_COLUMNS: PagedColumn<RecordStore<MoneyOwed>>[] = [
  { key: "total", header: "Total owed", numeric: true, sortValue: (s) => sumOf(s.rows), render: (s) => fmt$2(sumOf(s.rows)) },
  { key: "approved", header: "Approved", numeric: true, sortValue: (s) => countOf(s.rows, "approved"), render: (s) => countOf(s.rows, "approved").toLocaleString() },
  { key: "rejected", header: "Rejected", numeric: true, sortValue: (s) => countOf(s.rows, "rejected"), render: (s) => countOf(s.rows, "rejected").toLocaleString() },
  { key: "waiting", header: "Waiting", numeric: true, sortValue: (s) => countOf(s.rows, "waiting"), render: (s) => countOf(s.rows, "waiting").toLocaleString() },
];

const searchText = (m: MoneyOwed) =>
  [m.employee_full_name, m.storeDisplay, m.type, m.expense_description, m.reported_by, m.note, m.approval?.decided_by, m.approval?.reason].filter(Boolean).join(" ");

function MoneyOwedDetail({ m }: { m: MoneyOwed }) {
  return (
    <>
      <DetailItem label="Store" value={m.storeDisplay} />
      <DetailItem label="Amount" value={fmt$2(amountOf(m))} />
      <DetailItem label="Date" value={m.expense_date ? fmtDate(m.expense_date) : NO_VALUE} />
      <DetailItem label="Employee" value={m.employee_full_name} />
      <DetailItem label="Type" value={m.type} />
      <DetailItem label="Approval" value={<DecisionBadge m={m} large />} />
      <DetailItem label="Decided by" value={decidedText(m)} />
      <DetailItem label="Reported by" value={m.reported_by} />
      <DetailItem label="Why" value={m.expense_description} wide />
      {m.approval?.reason && <DetailItem label="Reason" value={m.approval.reason} wide />}
      {m.note && <DetailItem label="Note" value={m.note} wide />}
      {m.form_id && <DetailItem label="Old form" value={m.form_id} />}
    </>
  );
}

function MoneyOwedDialog({ records, total, onClose }: { records: MoneyOwed[]; total: number; onClose: () => void }) {
  return (
    <RecordsDialog
      title="Money Owed"
      category="finance"
      noun="report"
      rows={records}
      dateOf={dateOf}
      stats={[
        { label: "Total owed", value: fmt$Compact(total), sub: fmt$2(total), tone: "text-rose-600 dark:text-rose-400" },
        { label: "Approved", value: countOf(records, "approved").toLocaleString(), tone: "text-emerald-600 dark:text-emerald-400" },
        {
          label: "Rejected",
          value: countOf(records, "rejected").toLocaleString(),
          tone: countOf(records, "rejected") > 0 ? "text-rose-600 dark:text-rose-400" : undefined,
        },
        { label: "Waiting", value: countOf(records, "waiting").toLocaleString(), tone: countOf(records, "waiting") > 0 ? "text-amber-700 dark:text-amber-400" : undefined },
      ]}
      storeColumns={STORE_COLUMNS}
      columns={COLUMNS}
      rowKey={(m) => m.id}
      initialSort="date"
      searchText={searchText}
      detailTitle={(m) => (
        <span className="flex flex-wrap items-baseline justify-between gap-2">
          <span>{m.employee_full_name || NO_VALUE}</span>
          <span className="tabular-nums">{fmt$2(amountOf(m))}</span>
        </span>
      )}
      renderDetail={(m) => <MoneyOwedDetail m={m} />}
      onClose={onClose}
    />
  );
}

/** Every store's reports as one list, each named like every other card ("03795-00043 · Name"). */
function useMoneyOwedRecords(data: MoneyOwedSection): MoneyOwed[] {
  const { storeName } = useReport();
  return useMemo(
    () => data.stores.flatMap((store) => store.money_owed.map((m) => ({ ...m, store: store.store_number, storeDisplay: storeName(store.store_number) }))),
    [data, storeName],
  );
}

/** Money owed to employees across the stores: count, total, the latest reports and where each one's OK stands. */
export function BrMoneyOwedCard({ data }: { data: MoneyOwedSection }) {
  const records = useMoneyOwedRecords(data);
  const [open, setOpen] = useState(false);
  const latest = useMemo(() => [...records].sort((a, b) => compareText(b.expense_date ?? "", a.expense_date ?? "")), [records]);
  const total = useMemo(() => sumOf(records), [records]);
  const waiting = countOf(records, "waiting");
  const empty = records.length === 0;

  return (
    <V1Card
      reportId="br-money-owed"
      title="Money Owed"
      category="finance"
      period="R"
      span={2}
      headerNote={plural(records.length, "report")}
      onExpand={empty ? undefined : () => setOpen(true)}
    >
      {empty ? (
        <V1Empty icon={HandCoins}>No money owed in this range.</V1Empty>
      ) : (
        <div className="space-y-2">
          <V1MetricGrid cols={3}>
            <V1Metric label="Reports" value={records.length.toLocaleString()} size="sm" />
            <V1Metric label="Total Owed" value={<Money value={total} />} accent="text-rose-600 dark:text-rose-400" size="sm" />
            <V1Metric label="Waiting" value={waiting.toLocaleString()} accent={waiting > 0 ? "text-amber-700 dark:text-amber-400" : undefined} size="sm" />
          </V1MetricGrid>
          <div className="space-y-1.5">
            {latest.slice(0, CARD_LIST_LIMIT).map((m) => (
              <div key={m.id} className="border-b border-border/40 pb-1.5 last:border-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[11px] font-medium">
                    {m.employee_full_name || NO_VALUE}
                    <span className="ms-1.5 text-[10px] font-normal text-muted-foreground">
                      {[m.storeDisplay, m.expense_date ? fmtDate(m.expense_date) : null, m.type].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold tabular-nums">
                    {fmt$2(amountOf(m))}
                    <DecisionBadge m={m} />
                  </span>
                </div>
                {(m.expense_description || m.approval?.reason) && (
                  <p className="line-clamp-1 text-[10px] text-muted-foreground">
                    {m.approval?.status === "rejected" && m.approval.reason ? `Rejected: ${m.approval.reason}` : m.expense_description}
                  </p>
                )}
              </div>
            ))}
            {records.length > CARD_LIST_LIMIT && (
              <p className="text-[10px] text-muted-foreground">+{(records.length - CARD_LIST_LIMIT).toLocaleString()} more — open for all</p>
            )}
          </div>
        </div>
      )}
      {open && <MoneyOwedDialog records={records} total={total} onClose={() => setOpen(false)} />}
    </V1Card>
  );
}
