"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { FileArchive, Loader2, ReceiptText, RefreshCw, Store } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { PaystubPreview } from "@/components/paystubs/paystub-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { paystubsService } from "@/lib/api/services/paystubs.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import { saveBlob } from "@/lib/courses/download";
import { usePaystubs } from "@/lib/hooks/use-paystubs";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { formatUsd, periodLabel } from "@/lib/paystubs/format";
import { cn } from "@/lib/utils";
import { PAYSTUB_LANGUAGES, type Paystub, type PaystubLanguage } from "@/types/paystubs.types";

/** Each language in its own name: whoever needs it reads that one. */
const LANGUAGE_NAMES: Record<PaystubLanguage, string> = { en: "English", es: "Español", ar: "العربية" };

/** Weekly paystubs of the selected store's active employees, one by one or all in a zip. */
export function PaystubsPage() {
  const t = useTranslations("paystubs");
  const { selectedStore } = useSelectedStoreStore();
  const { canAccessRoute, overviewStores } = useAuthStore();
  const store = selectedStore ?? overviewStores?.[0];
  const canView = canAccessRoute({
    service: "Hiring",
    method: "GET",
    path: "/v1/stores/*/paystubs",
    storeId: store?.id,
  });

  if (!store?.storeId || !canView) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("title")} description={t("description")} />
        <EmptyState icon={Store} text={store?.storeId ? t("noAccess") : t("noStore")} />
      </div>
    );
  }

  // Keyed by store: another store starts at its own newest week.
  return <StorePaystubsView key={store.storeId} store={store.storeId} storeName={store.name} />;
}

function StorePaystubsView({ store, storeName }: { store: string; storeName?: string }) {
  const t = useTranslations("paystubs");
  const locale = useLocale();
  const [week, setWeek] = useState<string | null>(null);
  const [language, setLanguage] = useState<PaystubLanguage>(locale === "ar" ? "ar" : "en");
  const [opened, setOpened] = useState<Paystub | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const { data, isLoading, failed, retry } = usePaystubs(store, week);

  const shownWeek = week ?? data?.week ?? null;
  const paystubs = data?.paystubs ?? [];
  const isReady = !isLoading && !failed;

  const exportZip = async () => {
    if (!shownWeek) return;
    setIsExporting(true);
    try {
      saveBlob(await paystubsService.zip(store, shownWeek, language), `paystubs-${store}-${shownWeek}-${language}.zip`);
    } catch {
      toast.error(t("zipFailed"));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={storeName && storeName !== store ? `${store} · ${storeName}` : store}>
        {data && data.weeks.length > 0 && (
          <Select value={shownWeek ?? undefined} onValueChange={setWeek}>
            <SelectTrigger className="w-60" aria-label={t("week")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.weeks.map((start) => (
                <SelectItem key={start} value={start}>
                  <span dir="ltr">{periodLabel(start)}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select value={language} onValueChange={(value) => setLanguage(value as PaystubLanguage)}>
          <SelectTrigger className="w-32" aria-label={t("language")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAYSTUB_LANGUAGES.map((code) => (
              <SelectItem key={code} value={code}>
                {LANGUAGE_NAMES[code]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={exportZip} disabled={!isReady || paystubs.length === 0 || isExporting}>
          {isExporting ? <Loader2 className="animate-spin" /> : <FileArchive />}
          {isExporting ? t("exporting") : t("exportZip")}
        </Button>
      </PageHeader>

      {failed ? (
        <EmptyState icon={ReceiptText} text={t("loadFailed")}>
          <Button variant="outline" size="sm" onClick={retry}>
            <RefreshCw />
            {t("retry")}
          </Button>
        </EmptyState>
      ) : isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : paystubs.length === 0 ? (
        <EmptyState icon={ReceiptText} text={t("empty")} />
      ) : (
        <>
          <PaystubsTable paystubs={paystubs} onOpen={setOpened} />
          {data && data.without_paystub.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {t("without", { count: data.without_paystub.length })}{" "}
              {data.without_paystub.map((employee) => employee.name).join(", ")}
            </p>
          )}
        </>
      )}

      {opened && data && (
        <PaystubPreview
          store={store}
          paystub={opened}
          language={language}
          labels={data.labels[language]}
          onClose={() => setOpened(null)}
        />
      )}
    </div>
  );
}

function PaystubsTable({ paystubs, onOpen }: { paystubs: Paystub[]; onOpen: (paystub: Paystub) => void }) {
  const t = useTranslations("paystubs");

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("employee")}</TableHead>
            <TableHead className="text-end">{t("hours")}</TableHead>
            <TableHead className="text-end">{t("gross")}</TableHead>
            <TableHead className="text-end">{t("taxes")}</TableHead>
            <TableHead className="text-end">{t("deductions")}</TableHead>
            <TableHead className="text-end">{t("net")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {paystubs.map((paystub) => (
            <TableRow key={paystub.employee_id}>
              <TableCell>
                <p className="font-medium">{paystub.name}</p>
                <p className="text-xs text-muted-foreground">
                  {[paystub.employee_code, paystub.position].filter(Boolean).join(" · ")}
                </p>
              </TableCell>
              <NumberCell>{paystub.total_hours.toFixed(2)}</NumberCell>
              <NumberCell>{formatUsd(paystub.gross_pay)}</NumberCell>
              {paystub.total_tax === null ? (
                <TableCell className="text-end">
                  <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-400">
                    {t("taxPending")}
                  </Badge>
                </TableCell>
              ) : (
                <NumberCell>{formatUsd(paystub.total_tax)}</NumberCell>
              )}
              <NumberCell>{formatUsd(paystub.total_deductions)}</NumberCell>
              <NumberCell className="font-semibold">
                {paystub.net_pay === null ? "—" : formatUsd(paystub.net_pay)}
              </NumberCell>
              <TableCell className="text-end">
                <Button variant="outline" size="sm" onClick={() => onOpen(paystub)}>
                  <ReceiptText />
                  {t("open")}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function NumberCell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <TableCell className={cn("text-end tabular-nums", className)}>
      <span dir="ltr">{children}</span>
    </TableCell>
  );
}

function EmptyState({ icon: Icon, text, children }: { icon: typeof Store; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
      <Icon className="size-8 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}
