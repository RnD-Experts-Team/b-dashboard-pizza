"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowLeft, Check, Loader2, Pencil, Plus, RefreshCw, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { PerfectDayError, perfectDayAdminService } from "@/lib/api/services/perfect-day-admin.service";
import { useSupplierSchedules } from "@/lib/hooks/use-perfect-day-admin";
import { SCHEDULE_SUPPLIERS, type ScheduleSupplier, type SupplierSchedule, type SupplierScheduleInput } from "@/types/perfect-day-admin.types";
import { ISO_WEEKDAYS, uid } from "./model";
import { useStoreOptions } from "./store-multi-select";
import { useErrorText } from "./use-error-text";

const NO_DAY = "none";
const SKELETON_ROWS = 6;
const COLUMN_COUNT = 3;
/** 2024-01-01 is a Monday, so ISO weekday n falls on January n of this year. */
const MONDAY_YEAR = 2024;
/** A store has one Pepsi supplier: PepsiCo or G&J, never both. */
const PEPSI_FAMILY: readonly ScheduleSupplier[] = ["pepsico", "gj"];

/** The editable text of one schedule row. */
interface ScheduleDraft {
  key: string;
  supplier: ScheduleSupplier | "";
  cutoff_weekday: string;
  cutoff_time: string;
  delivery_weekday: string;
  next_cutoff_on: string;
}

/** One store and its saved schedules. */
interface StoreRow {
  store_id: string;
  store_name: string | null;
  schedules: SupplierSchedule[];
}

function toDraft(row: SupplierSchedule): ScheduleDraft {
  return {
    key: uid(),
    supplier: row.supplier,
    cutoff_weekday: String(row.cutoff_weekday),
    cutoff_time: row.cutoff_time,
    delivery_weekday: row.delivery_weekday === null ? NO_DAY : String(row.delivery_weekday),
    next_cutoff_on: row.next_cutoff_on ?? "",
  };
}

const isPepsi = (supplier: ScheduleSupplier | ""): boolean => supplier !== "" && PEPSI_FAMILY.includes(supplier);

/** Whether `supplier` clashes with a row other than `self`: listed twice, or a second Pepsi supplier. */
function isTaken(supplier: ScheduleSupplier, drafts: ScheduleDraft[], self: number): boolean {
  return drafts.some((d, i) => i !== self && (d.supplier === supplier || (isPepsi(supplier) && isPepsi(d.supplier))));
}

/** The first thing that keeps the store's rows from being saved, as an i18n key under `suppliers.problems`, or null. */
function firstProblem(drafts: ScheduleDraft[]): string | null {
  if (drafts.some((d) => d.supplier === "")) return "supplier";
  if (drafts.some((d) => d.cutoff_weekday === "")) return "cutoffDay";
  if (drafts.some((d) => d.cutoff_time === "")) return "cutoffTime";
  const suppliers = drafts.map((d) => d.supplier);
  if (new Set(suppliers).size !== suppliers.length) return "duplicate";
  if (drafts.filter((d) => isPepsi(d.supplier)).length > 1) return "onePepsi";
  return null;
}

function toInput(d: ScheduleDraft): SupplierScheduleInput {
  return {
    supplier: d.supplier as ScheduleSupplier,
    cutoff_weekday: Number(d.cutoff_weekday),
    cutoff_time: d.cutoff_time,
    delivery_weekday: d.delivery_weekday === NO_DAY ? null : Number(d.delivery_weekday),
    next_cutoff_on: d.next_cutoff_on === "" ? null : d.next_cutoff_on,
  };
}

/** A new row: the first supplier the store can still take. */
function newDraft(drafts: ScheduleDraft[]): ScheduleDraft {
  const free = SCHEDULE_SUPPLIERS.find((s) => !isTaken(s, drafts, -1));
  return { key: uid(), supplier: free ?? "", cutoff_weekday: "", cutoff_time: "", delivery_weekday: NO_DAY, next_cutoff_on: "" };
}

export function SupplierSchedulesView() {
  const t = useTranslations("perfectDayAdmin");
  const locale = useLocale();
  const errorText = useErrorText();
  const params = useParams();
  const base = `/${(params?.locale as string) || "en"}/dashboard/perfect-day`;
  const stores = useStoreOptions();
  const { data: saved, isLoading, error, reload, setData } = useSupplierSchedules();

  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<ScheduleDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const dayShort = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: "short" }), [locale]);
  const dayLong = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: "long" }), [locale]);
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }), [locale]);
  const weekdayShort = (iso: number) => dayShort.format(new Date(MONDAY_YEAR, 0, iso));
  const weekdayLong = (iso: number) => dayLong.format(new Date(MONDAY_YEAR, 0, iso));
  const showDate = (day: string) => dateFormat.format(new Date(`${day}T00:00:00`));

  /** Every store the user can pick, plus any the upstream has rows for; sorted by name. */
  const rows: StoreRow[] = useMemo(() => {
    const byStore = new Map<string, SupplierSchedule[]>();
    saved.forEach((r) => byStore.set(r.store_id, [...(byStore.get(r.store_id) ?? []), r]));
    const names = new Map(stores.map((s) => [s.id, s.name]));
    const known = stores.map((s): StoreRow => ({ store_id: s.id, store_name: s.name, schedules: byStore.get(s.id) ?? [] }));
    const extra = [...byStore.entries()]
      .filter(([id]) => !names.has(id))
      .map(([id, list]): StoreRow => ({ store_id: id, store_name: list[0]?.store_name ?? null, schedules: list }));
    return [...known, ...extra].sort((a, b) => (a.store_name ?? a.store_id).localeCompare(b.store_name ?? b.store_id));
  }, [saved, stores]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q === "") return rows;
    return rows.filter((r) => r.store_id.toLowerCase().includes(q) || (r.store_name ?? "").toLowerCase().includes(q));
  }, [rows, search]);

  const supplierName = (s: SupplierSchedule) => s.supplier_label ?? t(`scheduleSupplier.${s.supplier}`);

  const startEdit = (row: StoreRow) => {
    setEditing(row.store_id);
    setDrafts(row.schedules.map(toDraft));
    setSaveError(null);
  };
  const cancel = () => {
    setEditing(null);
    setDrafts([]);
    setSaveError(null);
  };
  const patch = (index: number, partial: Partial<ScheduleDraft>) => setDrafts((list) => list.map((d, i) => (i === index ? { ...d, ...partial } : d)));

  const problem = firstProblem(drafts);
  const canAdd = SCHEDULE_SUPPLIERS.some((s) => !isTaken(s, drafts, -1));

  const save = async (row: StoreRow) => {
    if (problem !== null) return;
    setSaving(true);
    setSaveError(null);
    try {
      const next = await perfectDayAdminService.saveSupplierSchedules(row.store_id, drafts.map(toInput));
      setData([...saved.filter((r) => r.store_id !== row.store_id), ...next]);
      toast.success(t("suppliers.saved", { store: row.store_name ?? row.store_id }));
      cancel();
    } catch (err) {
      // A 422 (both Pepsi suppliers, a repeated supplier) is shown beside the rows it is about.
      const message = errorText(err);
      if (err instanceof PerfectDayError && err.code === "VALIDATION_ERROR") setSaveError([message, ...err.details].filter(Boolean).join(" "));
      else toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("suppliers.title")} description={t("suppliers.description")}>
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
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("suppliers.searchPlaceholder")} className="ps-8" />
        </div>
        {!isLoading && !error && <span className="ms-auto text-sm text-muted-foreground">{t("suppliers.count", { shown: visible.length, total: rows.length })}</span>}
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
          <Table className="text-sm">
            <TableHeader>
              <TableRow>
                <TableHead className="sticky top-0 z-10 w-56 bg-background">{t("suppliers.columns.store")}</TableHead>
                <TableHead className="sticky top-0 z-10 bg-background">{t("suppliers.columns.schedules")}</TableHead>
                <TableHead className="sticky top-0 z-10 w-16 bg-background" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading &&
                Array.from({ length: SKELETON_ROWS }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: COLUMN_COUNT }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full max-w-40" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              {!isLoading &&
                visible.map((row) => {
                  const isEditing = editing === row.store_id;
                  return (
                    <Fragment key={row.store_id}>
                      <TableRow className={isEditing ? "bg-muted/40" : undefined}>
                        <TableCell className="align-top">
                          <div className="font-medium">{row.store_name ?? row.store_id}</div>
                          <div className="text-xs text-muted-foreground">{row.store_id}</div>
                        </TableCell>
                        <TableCell className="align-top">
                          {row.schedules.length === 0 ? (
                            <span className="text-xs text-muted-foreground">{t("suppliers.noneSet")}</span>
                          ) : (
                            <ul className="flex flex-wrap gap-1.5">
                              {row.schedules.map((s) => (
                                <li key={s.supplier}>
                                  <Badge variant="outline" className="gap-1 font-normal">
                                    <span className="font-medium">{supplierName(s)}</span>
                                    <span className="text-muted-foreground">
                                      {t("suppliers.cutoffShort", { day: weekdayShort(s.cutoff_weekday), time: s.cutoff_time })}
                                    </span>
                                    {s.delivery_weekday !== null && (
                                      <span className="text-muted-foreground">{t("suppliers.deliveryShort", { day: weekdayShort(s.delivery_weekday) })}</span>
                                    )}
                                    {s.next_cutoff_on && (
                                      <span className="text-muted-foreground">{t("suppliers.nextShort", { date: showDate(s.next_cutoff_on) })}</span>
                                    )}
                                  </Badge>
                                </li>
                              ))}
                            </ul>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex justify-end">
                            <Button size="icon" variant="ghost" className="h-8 w-8" disabled={editing !== null} onClick={() => startEdit(row)} aria-label={t("common.edit")}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      {isEditing && (
                        <TableRow className="bg-muted/40 hover:bg-muted/40">
                          <TableCell colSpan={COLUMN_COUNT} className="p-3">
                            <div className="space-y-3">
                              {drafts.length === 0 && <p className="text-xs text-muted-foreground">{t("suppliers.editEmpty")}</p>}
                              {drafts.map((d, index) => (
                                <div key={d.key} className="grid items-end gap-2 rounded-md border bg-background p-2 sm:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
                                  <Field label={t("suppliers.columns.supplier")}>
                                    <Select value={d.supplier} onValueChange={(v) => patch(index, { supplier: v as ScheduleSupplier })}>
                                      <SelectTrigger className="h-8" aria-label={t("suppliers.columns.supplier")}>
                                        <SelectValue placeholder={t("triggers.choose")} />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {SCHEDULE_SUPPLIERS.map((s) => (
                                          <SelectItem key={s} value={s} disabled={isTaken(s, drafts, index)}>
                                            {t(`scheduleSupplier.${s}`)}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </Field>
                                  <Field label={t("suppliers.columns.cutoffDay")}>
                                    <Select value={d.cutoff_weekday} onValueChange={(v) => patch(index, { cutoff_weekday: v })}>
                                      <SelectTrigger className="h-8" aria-label={t("suppliers.columns.cutoffDay")}>
                                        <SelectValue placeholder={t("triggers.choose")} />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {ISO_WEEKDAYS.map((day) => (
                                          <SelectItem key={day} value={String(day)}>
                                            {weekdayLong(day)}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </Field>
                                  <Field label={t("suppliers.columns.cutoffTime")}>
                                    <Input
                                      className="h-8"
                                      type="time"
                                      value={d.cutoff_time}
                                      aria-label={t("suppliers.columns.cutoffTime")}
                                      onChange={(e) => patch(index, { cutoff_time: e.target.value })}
                                    />
                                  </Field>
                                  <Field label={t("suppliers.columns.deliveryDay")}>
                                    <Select value={d.delivery_weekday} onValueChange={(v) => patch(index, { delivery_weekday: v })}>
                                      <SelectTrigger className="h-8" aria-label={t("suppliers.columns.deliveryDay")}>
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value={NO_DAY}>{t("suppliers.noDelivery")}</SelectItem>
                                        {ISO_WEEKDAYS.map((day) => (
                                          <SelectItem key={day} value={String(day)}>
                                            {weekdayLong(day)}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </Field>
                                  <Field label={t("suppliers.columns.nextCutoff")}>
                                    <Input
                                      className="h-8"
                                      type="date"
                                      value={d.next_cutoff_on}
                                      aria-label={t("suppliers.columns.nextCutoff")}
                                      onChange={(e) => patch(index, { next_cutoff_on: e.target.value })}
                                    />
                                  </Field>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="h-8 w-8 text-destructive hover:text-destructive"
                                    onClick={() => setDrafts((list) => list.filter((_, i) => i !== index))}
                                    aria-label={t("suppliers.remove")}
                                  >
                                    <X className="h-4 w-4" />
                                  </Button>
                                </div>
                              ))}

                              <p className="text-xs text-muted-foreground">{t("suppliers.hint")}</p>
                              {problem && <p className="text-xs text-destructive">{t(`suppliers.problems.${problem}`)}</p>}
                              {saveError && <p className="text-xs text-destructive">{saveError}</p>}

                              <div className="flex flex-wrap items-center gap-2">
                                <Button type="button" variant="outline" size="sm" disabled={!canAdd || saving} onClick={() => setDrafts((list) => [...list, newDraft(list)])}>
                                  <Plus className="h-4 w-4" />
                                  {t("suppliers.add")}
                                </Button>
                                <div className="ms-auto flex gap-2">
                                  <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={cancel}>
                                    {t("common.cancel")}
                                  </Button>
                                  <Button type="button" size="sm" disabled={saving || problem !== null} onClick={() => void save(row)}>
                                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                                    {t("common.save")}
                                  </Button>
                                </div>
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              {!isLoading && visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={COLUMN_COUNT} className="py-16 text-center text-sm text-muted-foreground">
                    {t("suppliers.empty")}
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

/** A small labelled cell of the schedule editor. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <span className="block text-[11px] font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
