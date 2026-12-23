"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2, Send, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { kpiService } from "@/lib/api/services/kpi.service";
import { useKpiErrorText } from "@/lib/hooks/use-kpi-error-text";
import { DISPUTE_CATEGORIES, MAX_REASON_LENGTH, PENALTY_LINE, categoryMax } from "@/lib/kpi/disputes";
import { toKpiError, type KpiError } from "@/lib/kpi/errors";
import { points, shortDay } from "@/lib/kpi/format";
import { playSfx } from "@/lib/uisfx/play";
import { cn } from "@/lib/utils";
import type { KpiWeek, ScoreDispute } from "@/types/kpi.types";
import { FilePicker } from "../shared/file-picker";
import { KpiDialogContent } from "../shared/kpi-dialog";
import { KpiSelect } from "../shared/kpi-picker";
import { KPI_CONTROL, KpiFieldError, KpiNotice } from "../shared/kpi-ui";
import type { DisputeTarget } from "./week-breakdown";

/** Whether the server has a dispute for this week and line after all. */
type Landed = (weekStart: string, line: string) => Promise<boolean>;

/** The count shows once the reason gets near the limit. */
const COUNT_FROM = MAX_REASON_LENGTH - 500;

export function DisputeDialog({
  store,
  week,
  target,
  onClose,
  onSent,
  landed,
}: {
  store: string;
  week: KpiWeek;
  /** null = closed. */
  target: DisputeTarget | null;
  onClose: () => void;
  onSent: (dispute: ScoreDispute) => void;
  landed: Landed;
}) {
  // Every opening is a new form, so it always opens empty: one that was cancelled must not
  // come back with its text and files. The last one is kept while the dialog animates away.
  const [shown, setShown] = useState(() => (target ? { target, opening: 0 } : null));
  if (target && target !== shown?.target) setShown({ target, opening: (shown?.opening ?? 0) + 1 });
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      {shown && (
        <DisputeForm
          key={shown.opening}
          store={store}
          week={week}
          target={shown.target}
          busy={busy}
          setBusy={setBusy}
          abortRef={abortRef}
          onClose={onClose}
          onSent={onSent}
          landed={landed}
        />
      )}
    </Dialog>
  );
}

function DisputeForm({
  store,
  week,
  target,
  busy,
  setBusy,
  abortRef,
  onClose,
  onSent,
  landed,
}: {
  store: string;
  week: KpiWeek;
  target: DisputeTarget;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  abortRef: React.RefObject<AbortController | null>;
  onClose: () => void;
  onSent: (dispute: ScoreDispute) => void;
  landed: Landed;
}) {
  const t = useTranslations("kpi.disputeForm");
  const tCategory = useTranslations("kpi.categories");
  const locale = useLocale();
  const errorText = useKpiErrorText();
  const id = useId();
  const [category, setCategory] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<KpiError | null>(null);
  const [progress, setProgress] = useState(0);

  const missingCategory = tried && !category;
  const missingReason = tried && !reason.trim();
  const dirty = category !== null || reason.trim().length > 0 || files.length > 0;
  const outside = error ? (error.code === "VALIDATION" ? error.messageOutside("category", "reason", "files") : errorText(error)) : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setTried(true);
    if (!category || !reason.trim()) {
      document.getElementById(category ? `${id}-reason` : `${id}-category`)?.focus();
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    setProgress(0);
    let uploaded = false;
    const sent = () => {
      playSfx("success");
      toast.success(t("sentToast", { line: target.label }), { description: t("sentToastBody") });
    };
    try {
      const dispute = await kpiService.submitDispute(
        store,
        { week_start: week.week_start, line: target.line, category, reason: reason.trim(), files },
        {
          signal: controller.signal,
          onProgress: (percent) => {
            uploaded = percent >= 100;
            setProgress(percent);
          },
        },
      );
      sent();
      onSent(dispute);
      onClose();
    } catch (err) {
      const failure = toKpiError(err);
      // Cut off after everything was sent: the server may have it already, and sending it
      // again would only say "already disputed". So look before saying it failed.
      if ((failure.mayHaveLanded || (failure.code === "CANCELLED" && uploaded)) && (await landed(week.week_start, target.line))) {
        sent();
        onClose();
        return;
      }
      setError(failure.code === "CANCELLED" ? null : failure);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KpiDialogContent
      title={target.line === PENALTY_LINE ? t("titlePenalty") : t("title", { line: target.label })}
      description={t("about", {
        from: shortDay(week.week_start, locale),
        to: shortDay(week.week_end, locale),
        points: points(target.lost),
      })}
      locked={busy || dirty}
      footer={
        <>
          {outside && (
            <KpiNotice tone="error" icon={TriangleAlert} role="alert">
              {outside}
            </KpiNotice>
          )}
          {busy && files.length > 0 && (
            <div className="flex flex-col gap-1.5" role="status">
              <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                <span>{progress < 100 ? t("uploading") : t("saving")}</span>
                <span dir="ltr">{progress}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-border">
                <div className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className={cn(KPI_CONTROL, "flex-1 bg-card sm:flex-none")}
              onClick={() => (busy ? abortRef.current?.abort() : onClose())}
            >
              {busy ? t("stop") : t("cancel")}
            </Button>
            <Button type="submit" form={`${id}-form`} className={cn(KPI_CONTROL, "flex-1 sm:flex-none")} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send className="rtl:-scale-x-100" aria-hidden />}
              {busy ? t("sending") : t("send")}
            </Button>
          </div>
        </>
      }
    >
      <form id={`${id}-form`} onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4.5 pb-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={`${id}-category`} className="font-semibold">
            {t("category")}
          </label>
          <KpiSelect
            id={`${id}-category`}
            options={DISPUTE_CATEGORIES.map(({ id: value, max }) => ({ value, label: tCategory(value), hint: t("upTo", { percent: max }) }))}
            value={category}
            onChange={(next) => {
              setCategory(next);
              setError(null);
            }}
            placeholder={t("categoryPick")}
            searchPlaceholder={t("categorySearch")}
            invalid={missingCategory || !!error?.fieldMessage("category")}
            describedBy={`${id}-category-note`}
            disabled={busy}
          />
          <KpiFieldError id={`${id}-category-note`}>
            {error?.fieldMessage("category") ?? (missingCategory ? t("categoryMissing") : null)}
          </KpiFieldError>
          {category && (
            <p className="text-xs text-muted-foreground motion-safe:animate-in motion-safe:fade-in-0">
              {t("categoryMax", { percent: categoryMax(category) })}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={`${id}-reason`} className="font-semibold">
            {t("reason")}
          </label>
          <Textarea
            dir="auto"
            id={`${id}-reason`}
            rows={4}
            maxLength={MAX_REASON_LENGTH}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t("reasonHint")}
            disabled={busy}
            aria-invalid={missingReason || !!error?.fieldMessage("reason") || undefined}
            aria-describedby={`${id}-reason-note`}
            className="max-h-60 min-h-24 rounded-lg bg-card text-base sm:text-sm"
          />
          <KpiFieldError id={`${id}-reason-note`}>
            {error?.fieldMessage("reason") ?? (missingReason ? t("reasonMissing") : null)}
          </KpiFieldError>
          {reason.length >= COUNT_FROM && (
            <p className="text-end text-xs text-muted-foreground tabular-nums">
              {t("reasonLeft", { count: MAX_REASON_LENGTH - reason.length })}
            </p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="font-semibold">
            {t("proof")} <span className="font-normal text-muted-foreground">{t("optional")}</span>
          </span>
          <FilePicker id={`${id}-files`} files={files} onChange={setFiles} error={error?.fieldMessage("files")} disabled={busy} />
        </div>
      </form>
    </KpiDialogContent>
  );
}
