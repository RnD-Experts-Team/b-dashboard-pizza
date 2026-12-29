"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { paystubsService } from "@/lib/api/services/paystubs.service";
import { saveBlob } from "@/lib/courses/download";
import { formatDay, formatUsd, periodLabel } from "@/lib/paystubs/format";
import { cn } from "@/lib/utils";
import type { Paystub, PaystubLanguage } from "@/types/paystubs.types";

/** Earnings that show their hours and rate; the others are amounts only. */
const WORKED_LINES = ["regular", "overtime", "performance"];

/** A paystub only lists what is not zero. */
const paidLines = (lines: Record<string, number>) => Object.entries(lines).filter(([, amount]) => amount !== 0);

interface PaystubPreviewProps {
  store: string;
  paystub: Paystub;
  language: PaystubLanguage;
  labels: Record<string, string>;
  onClose: () => void;
}

/** One paystub on screen, in the paystub's own language, with its PDF to download. */
export function PaystubPreview({ store, paystub, language, labels, onClose }: PaystubPreviewProps) {
  const t = useTranslations("paystubs");
  const [isDownloading, setIsDownloading] = useState(false);

  const download = async () => {
    setIsDownloading(true);
    try {
      const blob = await paystubsService.pdf(store, paystub.employee_id, paystub.week_start, language);
      saveBlob(blob, `${paystub.name} ${paystub.week_start}.pdf`);
    } catch {
      toast.error(t("pdfFailed"));
    } finally {
      setIsDownloading(false);
    }
  };

  const rate: Record<string, string> = {
    regular: formatUsd(paystub.base_pay),
    overtime: `${formatUsd(paystub.base_pay)} × ${paystub.overtime_rate}`,
    performance: formatUsd(paystub.performance_rate),
  };
  const hours: Record<string, string> = {
    regular: paystub.regular_hours.toFixed(2),
    overtime: paystub.overtime_hours.toFixed(2),
  };
  const deductions = paidLines(paystub.deductions);
  const score = `${Number((paystub.performance_score * 100).toFixed(2))}%`;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-4 sm:max-w-2xl">
        <DialogHeader className="flex-row flex-wrap items-center justify-between gap-2 pe-8">
          <div className="space-y-1 text-start">
            <DialogTitle>{paystub.name}</DialogTitle>
            <DialogDescription>
              <span dir="ltr">{periodLabel(paystub.week_start)}</span>
            </DialogDescription>
          </div>
          <Button size="sm" onClick={download} disabled={isDownloading}>
            {isDownloading ? <Loader2 className="animate-spin" /> : <Download />}
            {t("download")}
          </Button>
        </DialogHeader>

        <div dir={language === "ar" ? "rtl" : "ltr"} lang={language} className="space-y-4 overflow-y-auto text-sm">
          <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            <Fact label={labels.position} value={paystub.position ?? "-"} />
            <Fact label={labels.check_date} value={formatDay(paystub.check_date)} />
            <Fact label={labels.employee_code} value={paystub.employee_code ?? "-"} />
            <Fact label={labels.total_hours} value={paystub.total_hours.toFixed(2)} />
          </dl>

          <div className="grid grid-cols-2 gap-2">
            <Result label={labels.gross_pay} value={formatUsd(paystub.gross_pay)} />
            <Result
              strong
              label={labels.net_pay}
              value={paystub.net_pay === null ? null : formatUsd(paystub.net_pay)}
              pending={labels.tax_pending}
            />
          </div>

          <Section title={labels.earnings}>
            {paidLines(paystub.earnings).map(([line, amount]) => (
              <Line
                key={line}
                label={line === "performance" ? `${labels[line]} (${labels.score} ${score})` : labels[line]}
                detail={WORKED_LINES.includes(line) ? [hours[line], rate[line]].filter(Boolean).join(" × ") : undefined}
                value={formatUsd(amount)}
              />
            ))}
            <Line total label={labels.total} value={formatUsd(paystub.gross_pay)} />
          </Section>

          {paystub.total_tax !== 0 && (
            <Section title={labels.taxes}>
              <Line
                total
                label={labels.total_tax}
                value={paystub.total_tax === null ? null : formatUsd(paystub.total_tax)}
                pending={labels.tax_pending}
              />
            </Section>
          )}

          {deductions.length > 0 && (
            <Section title={labels.deductions}>
              {deductions.map(([line, amount]) => (
                <Line key={line} label={labels[line]} value={formatUsd(amount)} />
              ))}
              <Line total label={labels.total_deductions} value={formatUsd(paystub.total_deductions)} />
            </Section>
          )}

          <div className="rounded-md border border-primary/40 bg-primary/5 px-3 text-base">
            <Line
              total
              label={labels.net_pay}
              value={paystub.net_pay === null ? null : formatUsd(paystub.net_pay)}
              pending={labels.tax_pending}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium" dir="ltr">{value}</dd>
    </div>
  );
}

const PENDING_CLASS = "text-amber-700 dark:text-amber-400";

function Result({ label, value, pending, strong }: { label: string; value: string | null; pending?: string; strong?: boolean }) {
  return (
    <div className={cn("rounded-md border p-3 text-center", strong && "border-primary/40 bg-primary/5")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      {value === null ? (
        <p className={cn("font-medium", PENDING_CLASS)}>{pending}</p>
      ) : (
        <p className="text-xl font-semibold tabular-nums" dir="ltr">{value}</p>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="rounded-md bg-muted px-3 py-1.5 font-heading font-semibold">{title}</h3>
      <div className="divide-y px-3">{children}</div>
    </section>
  );
}

interface LineProps {
  label: string;
  value: string | null;
  detail?: string;
  pending?: string;
  total?: boolean;
}

function Line({ label, value, detail, pending, total }: LineProps) {
  return (
    <div className={cn("flex items-baseline gap-3 py-1.5", total && "font-semibold")}>
      <span className="flex-1">{label}</span>
      {detail && <span className="text-xs text-muted-foreground tabular-nums" dir="ltr">{detail}</span>}
      {value === null ? (
        <span className={PENDING_CLASS}>{pending}</span>
      ) : (
        <span className="min-w-24 text-end tabular-nums"><bdi dir="ltr">{value}</bdi></span>
      )}
    </div>
  );
}
