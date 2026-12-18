"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowLeft, Check, Loader2, Pencil, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { perfectDayAdminService } from "@/lib/api/services/perfect-day-admin.service";
import { useCashSettings } from "@/lib/hooks/use-perfect-day-admin";
import type { CashSettingsInput, Decimal, StoreCashSettings } from "@/types/perfect-day-admin.types";
import { ISO_WEEKDAYS } from "./model";
import { useStoreOptions } from "./store-multi-select";
import { useErrorText } from "./use-error-text";

const NO_DAY = "none";
const SKELETON_ROWS = 6;
const COLUMN_COUNT = 8;
const DEFAULT_REGISTER_FLOAT = 50;
const DEFAULT_TOLERANCE = 5;
const ACCOUNT_ENDING_LENGTH = 4;
const MONEY_DIGITS = 2;
/** 2024-01-01 is a Monday, so ISO weekday n falls on January n of this year. */
const MONDAY_YEAR = 2024;

// Everything that is not a digit: "12-34 5678" is stripped to "12345678".
// Tester: https://regex101.com/?flavor=javascript&regex=%5CD&testString=12-34%205678
const NON_DIGIT_RE = /\D/g;

/** The editable text of one row. */
interface Draft {
  safe_fund_amount: string;
  register_float: string;
  over_short_tolerance: string;
  deposit_weekday: string;
  bank_name: string;
  bank_account_ending: string;
}

const asText = (v: Decimal | null): string => (v === null ? "" : String(v));

function toDraft(row: StoreCashSettings): Draft {
  return {
    safe_fund_amount: asText(row.safe_fund_amount),
    register_float: asText(row.register_float),
    over_short_tolerance: asText(row.over_short_tolerance),
    deposit_weekday: row.deposit_weekday === null ? NO_DAY : String(row.deposit_weekday),
    bank_name: row.bank_name ?? "",
    bank_account_ending: row.bank_account_ending ?? "",
  };
}

const isAmount = (v: string): boolean => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0;

/** A row is valid when the two amounts with defaults are present and every amount is a non-negative number. */
function isValid(d: Draft): boolean {
  return isAmount(d.register_float) && isAmount(d.over_short_tolerance) && (d.safe_fund_amount.trim() === "" || isAmount(d.safe_fund_amount));
}

function toInput(d: Draft): CashSettingsInput {
  return {
    safe_fund_amount: d.safe_fund_amount.trim() === "" ? null : Number(d.safe_fund_amount),
    register_float: Number(d.register_float),
    over_short_tolerance: Number(d.over_short_tolerance),
    deposit_weekday: d.deposit_weekday === NO_DAY ? null : Number(d.deposit_weekday),
    bank_name: d.bank_name.trim() || null,
    bank_account_ending: d.bank_account_ending || null,
  };
}

export function CashSettingsView() {
  const t = useTranslations("perfectDayAdmin");
  const locale = useLocale();
  const errorText = useErrorText();
  const params = useParams();
  const base = `/${(params?.locale as string) || "en"}/dashboard/perfect-day`;
  const stores = useStoreOptions();
  const { data: saved, isLoading, error, reload, setData } = useCashSettings();

  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const money = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: MONEY_DIGITS, maximumFractionDigits: MONEY_DIGITS }), [locale]);
  const dayName = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: "long" }), [locale]);
  const showMoney = (v: Decimal | null) => (v === null ? t("common.none") : money.format(Number(v)));
  const weekdayLabel = (iso: number) => dayName.format(new Date(MONDAY_YEAR, 0, iso));

  /** Every store: its saved row, or the defaults the upstream would answer with. */
  const rows: StoreCashSettings[] = useMemo(() => {
    const byStore = new Map(saved.map((r) => [r.store_id, r]));
    const known = stores.map(
      (s): StoreCashSettings =>
        byStore.get(s.id) ?? {
          store_id: s.id,
          store_name: s.name,
          safe_fund_amount: null,
          register_float: DEFAULT_REGISTER_FLOAT,
          over_short_tolerance: DEFAULT_TOLERANCE,
          deposit_weekday: null,
          bank_name: null,
          bank_account_ending: null,
        },
    );
    const names = new Map(stores.map((s) => [s.id, s.name]));
    const extra = saved.filter((r) => !names.has(r.store_id));
    return [...known.map((r) => ({ ...r, store_name: names.get(r.store_id) ?? r.store_name })), ...extra].sort((a, b) =>
      (a.store_name ?? a.store_id).localeCompare(b.store_name ?? b.store_id),
    );
  }, [saved, stores]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q === "") return rows;
    return rows.filter((r) => r.store_id.toLowerCase().includes(q) || (r.store_name ?? "").toLowerCase().includes(q));
  }, [rows, search]);

  const startEdit = (row: StoreCashSettings) => {
    setEditing(row.store_id);
    setDraft(toDraft(row));
  };
  const cancel = () => {
    setEditing(null);
    setDraft(null);
  };
  const patch = (partial: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...partial } : d));

  const save = async (row: StoreCashSettings) => {
    if (!draft || !isValid(draft)) return;
    const input = toInput(draft);
    setSaving(true);
    try {
      await perfectDayAdminService.saveCashSettings(row.store_id, input);
      const updated: StoreCashSettings = { ...row, ...input };
      setData([...saved.filter((r) => r.store_id !== row.store_id), updated]);
      toast.success(t("cash.saved", { store: row.store_name ?? row.store_id }));
      cancel();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("cash.title")} description={t("cash.description")}>
        <Button asChild variant="ghost" size="sm">
          <Link href={`${base}/templates`}>
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {t("editor.back")}
          </Link>
        </Button>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("cash.searchPlaceholder")} className="ps-8" />
        </div>
        {!isLoading && !error && <span className="ms-auto text-sm text-muted-foreground">{t("cash.count", { shown: visible.length, total: rows.length })}</span>}
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <p className="text-sm text-destructive">{errorText(error)}</p>
          <Button variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            {t("common.retry")}
          </Button>
        </div>
      ) : (
        <div className="max-h-[70vh] overflow-auto rounded-md border [&_[data-slot=table-container]]:overflow-visible">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="sticky top-0 z-10 bg-background">{t("cash.columns.store")}</TableHead>
                <TableHead className="sticky top-0 z-10 bg-background text-end">{t("cash.columns.safeFund")}</TableHead>
                <TableHead className="sticky top-0 z-10 bg-background text-end">{t("cash.columns.registerFloat")}</TableHead>
                <TableHead className="sticky top-0 z-10 bg-background text-end">{t("cash.columns.tolerance")}</TableHead>
                <TableHead className="sticky top-0 z-10 bg-background">{t("cash.columns.depositDay")}</TableHead>
                <TableHead className="sticky top-0 z-10 bg-background">{t("cash.columns.bank")}</TableHead>
                <TableHead className="sticky top-0 z-10 bg-background">{t("cash.columns.accountEnding")}</TableHead>
                <TableHead className="sticky top-0 z-10 w-24 bg-background" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading &&
                Array.from({ length: SKELETON_ROWS }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: COLUMN_COUNT }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full max-w-24" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              {!isLoading &&
                visible.map((row) => {
                  const isEditing = editing === row.store_id && draft !== null;
                  return (
                    <TableRow key={row.store_id}>
                      <TableCell>
                        <div className="font-medium">{row.store_name ?? row.store_id}</div>
                        <div className="text-xs text-muted-foreground">{row.store_id}</div>
                      </TableCell>
                      {isEditing ? (
                        <>
                          <TableCell>
                            <AmountInput label={t("cash.columns.safeFund")} value={draft.safe_fund_amount} optional onChange={(v) => patch({ safe_fund_amount: v })} />
                          </TableCell>
                          <TableCell>
                            <AmountInput label={t("cash.columns.registerFloat")} value={draft.register_float} onChange={(v) => patch({ register_float: v })} />
                          </TableCell>
                          <TableCell>
                            <AmountInput label={t("cash.columns.tolerance")} value={draft.over_short_tolerance} onChange={(v) => patch({ over_short_tolerance: v })} />
                          </TableCell>
                          <TableCell>
                            <Select value={draft.deposit_weekday} onValueChange={(v) => patch({ deposit_weekday: v })}>
                              <SelectTrigger className="h-8 w-32" aria-label={t("cash.columns.depositDay")}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NO_DAY}>{t("cash.noDay")}</SelectItem>
                                {ISO_WEEKDAYS.map((d) => (
                                  <SelectItem key={d} value={String(d)}>
                                    {weekdayLabel(d)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Input className="h-8 w-36" value={draft.bank_name} aria-label={t("cash.columns.bank")} onChange={(e) => patch({ bank_name: e.target.value })} />
                          </TableCell>
                          <TableCell>
                            <Input
                              className="h-8 w-24"
                              dir="ltr"
                              inputMode="numeric"
                              placeholder="1234"
                              value={draft.bank_account_ending}
                              aria-label={t("cash.columns.accountEnding")}
                              onChange={(e) => patch({ bank_account_ending: e.target.value.replace(NON_DIGIT_RE, "").slice(-ACCOUNT_ENDING_LENGTH) })}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-1">
                              <Button size="icon" className="h-8 w-8" disabled={saving || !isValid(draft)} onClick={() => void save(row)} aria-label={t("common.save")}>
                                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                              </Button>
                              <Button size="icon" variant="ghost" className="h-8 w-8" disabled={saving} onClick={cancel} aria-label={t("common.cancel")}>
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell className="text-end tabular-nums">{showMoney(row.safe_fund_amount)}</TableCell>
                          <TableCell className="text-end tabular-nums">{showMoney(row.register_float)}</TableCell>
                          <TableCell className="text-end tabular-nums">{showMoney(row.over_short_tolerance)}</TableCell>
                          <TableCell>{row.deposit_weekday === null ? t("common.none") : weekdayLabel(row.deposit_weekday)}</TableCell>
                          <TableCell>{row.bank_name ?? t("common.none")}</TableCell>
                          <TableCell dir="ltr" className="text-start tabular-nums">
                            {row.bank_account_ending ? `•••• ${row.bank_account_ending}` : t("common.none")}
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end">
                              <Button size="icon" variant="ghost" className="h-8 w-8" disabled={editing !== null} onClick={() => startEdit(row)} aria-label={t("common.edit")}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  );
                })}
              {!isLoading && visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={COLUMN_COUNT} className="py-16 text-center text-sm text-muted-foreground">
                    {t("cash.empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function AmountInput({ label, value, optional = false, onChange }: { label: string; value: string; optional?: boolean; onChange: (v: string) => void }) {
  const invalid = optional && value.trim() === "" ? false : !isAmount(value);
  return (
    <Input
      className="h-8 w-24 text-end"
      type="number"
      inputMode="decimal"
      min={0}
      step="0.01"
      value={value}
      aria-label={label}
      aria-invalid={invalid}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
