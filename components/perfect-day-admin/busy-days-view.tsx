"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowLeft, ChevronLeft, ChevronRight, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { perfectDayAdminService } from "@/lib/api/services/perfect-day-admin.service";
import { useBusyDays } from "@/lib/hooks/use-perfect-day-admin";
import type { BusyDay } from "@/types/perfect-day-admin.types";
import { useStoreOptions } from "./store-multi-select";
import { useErrorText } from "./use-error-text";
import { OverflowText } from "@/components/perfect-day/overflow-text";

const ALL_STORES = "all";
const SKELETON_ROWS = 4;
const FIRST_OF_MONTH = 1;

/** YYYY-MM-DD for a local date. */
const isoDay = (d: Date): string => d.toLocaleDateString("en-CA");

/** A YYYY-MM-DD string as a local date (never shifted by the time zone). */
function parseDay(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function BusyDaysView() {
  const t = useTranslations("perfectDayAdmin");
  const locale = useLocale();
  const errorText = useErrorText();
  const params = useParams();
  const base = `/${(params?.locale as string) || "en"}/dashboard/perfect-day`;
  const stores = useStoreOptions();

  const [monthStart, setMonthStart] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), FIRST_OF_MONTH);
  });
  const from = isoDay(monthStart);
  const to = isoDay(new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0));
  const { data: days, isLoading, error, reload } = useBusyDays(from, to);

  const [scope, setScope] = useState<string>(ALL_STORES);
  const [date, setDate] = useState(from);
  const [label, setLabel] = useState("");
  const [adding, setAdding] = useState(false);
  const [toDelete, setToDelete] = useState<BusyDay | null>(null);

  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(monthStart);
  const dayLabel = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" }), [locale]);
  const storeName = (id: string | null) => (id === null ? t("busy.allStores") : (stores.find((s) => s.id === id)?.name ?? id));

  const sorted = useMemo(() => [...days].sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label)), [days]);

  const shiftMonth = (delta: number) => {
    const next = new Date(monthStart.getFullYear(), monthStart.getMonth() + delta, FIRST_OF_MONTH);
    setMonthStart(next);
    setDate(isoDay(next));
  };

  const add = async () => {
    setAdding(true);
    try {
      await perfectDayAdminService.createBusyDay({ store_id: scope === ALL_STORES ? null : scope, date, label: label.trim() });
      toast.success(t("busy.added"));
      setLabel("");
      // An added day outside the month on screen would not show: follow it.
      const added = parseDay(date);
      if (added.getFullYear() !== monthStart.getFullYear() || added.getMonth() !== monthStart.getMonth()) {
        setMonthStart(new Date(added.getFullYear(), added.getMonth(), FIRST_OF_MONTH));
      } else {
        reload();
      }
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setAdding(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const target = toDelete;
    try {
      await perfectDayAdminService.deleteBusyDay(target.id);
      toast.success(t("busy.removed"));
      setToDelete(null);
      reload();
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("busy.title")} description={t("busy.description")}>
        <Button asChild variant="ghost" size="sm">
          <Link href={`${base}/templates`}>
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {t("editor.back")}
          </Link>
        </Button>
      </PageHeader>

      {/* Add: the one action of this page */}
      <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 sm:items-end lg:grid-cols-[1fr_11rem_1.5fr_auto]">
        <div className="space-y-2">
          <Label htmlFor="pd-busy-scope">{t("busy.scope")}</Label>
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger id="pd-busy-scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_STORES}>{t("busy.allStores")}</SelectItem>
              {stores.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {`${s.name} (${s.id})`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="pd-busy-date">{t("busy.date")}</Label>
          <Input id="pd-busy-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pd-busy-label">{t("busy.label")}</Label>
          <Input id="pd-busy-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("busy.labelPlaceholder")} />
        </div>
        <Button onClick={() => void add()} disabled={adding || date === "" || label.trim() === ""}>
          {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {t("busy.add")}
        </Button>
      </div>

      {/* Month switcher */}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => shiftMonth(-1)} aria-label={t("busy.previousMonth")}>
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
        </Button>
        <h2 className="min-w-40 text-center font-heading text-lg font-semibold">{monthLabel}</h2>
        <Button variant="outline" size="icon" onClick={() => shiftMonth(1)} aria-label={t("busy.nextMonth")}>
          <ChevronRight className="h-4 w-4 rtl:rotate-180" />
        </Button>
        {!isLoading && !error && <span className="ms-auto text-sm text-muted-foreground">{t("busy.count", { count: sorted.length })}</span>}
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-12 text-center">
          <p className="text-sm text-destructive">{errorText(error)}</p>
          <Button variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            {t("common.retry")}
          </Button>
        </div>
      ) : (
        <div className="max-h-[60vh] divide-y overflow-y-auto rounded-md border">
          {isLoading && Array.from({ length: SKELETON_ROWS }).map((_, i) => <Skeleton key={i} className="m-3 h-6 w-auto" />)}
          {!isLoading && sorted.length === 0 && <p className="py-12 text-center text-sm text-muted-foreground">{t("busy.empty")}</p>}
          {!isLoading &&
            sorted.map((d) => (
              <div key={d.id} className="flex items-center gap-3 p-3">
                <span className="w-28 shrink-0 text-sm font-medium tabular-nums">{dayLabel.format(parseDay(d.date))}</span>
                <OverflowText className="min-w-0 flex-1 truncate text-sm">{d.label}</OverflowText>
                <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{storeName(d.store_id)}</span>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setToDelete(d)} aria-label={t("common.delete")}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
        </div>
      )}

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("busy.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("busy.deleteBody", { label: toDelete?.label ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmDelete()}>{t("common.delete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
