"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, ChevronDown, Loader2, Receipt, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { kpiService } from "@/lib/api/services/kpi.service";
import { useKpiPayments } from "@/lib/hooks/use-kpi";
import type { KpiResource } from "@/lib/hooks/use-kpi-resource";
import { useKpiErrorText } from "@/lib/hooks/use-kpi-error-text";
import { useKpiWrite } from "@/lib/hooks/use-kpi-write";
import { toKpiError } from "@/lib/kpi/errors";
import { momentDay, points, shortDay } from "@/lib/kpi/format";
import { laborOf } from "@/lib/kpi/labor";
import { changesSince, paidSummary, type PaidChange } from "@/lib/kpi/managers";
import { playSfx } from "@/lib/uisfx/play";
import { cn } from "@/lib/utils";
import type { KpiPayment, PeriodKpiResponse } from "@/types/kpi.types";
import { KpiDialogContent } from "../shared/kpi-dialog";
import { KpiErrorState, KpiLoading, KpiMessage, KpiRowsSkeleton } from "../shared/kpi-states";
import { KPI_CONTROL, KPI_ENTER, KPI_TEXT, KpiCard, KpiDelta, KpiNotice } from "../shared/kpi-ui";
import { useKpiManagement, useRefreshableList } from "./context";
import { usePositionName } from "./managers-tab";

/** Names listed before "and N more": enough to recognise the change. */
const NAMES_SHOWN = 8;

export function PaymentsTab({ data }: { data: PeriodKpiResponse }) {
  const t = useTranslations("kpi.payments");
  const { period, refreshPeriod } = useKpiManagement();
  const payments = useKpiPayments(period, true);
  useRefreshableList(payments.refresh);
  const [justSaved, setJustSaved] = useState<number | null>(null);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SaveCard
        data={data}
        payments={payments}
        justSaved={justSaved}
        onSaved={(version, listed) => {
          setJustSaved(version);
          if (!listed) void payments.refresh();
          void refreshPeriod();
        }}
      />
      {payments.error ? (
        <KpiErrorState error={payments.error} onRetry={payments.retry} />
      ) : !payments.data ? (
        <KpiLoading>
          <KpiRowsSkeleton rows={5} />
        </KpiLoading>
      ) : payments.data.length === 0 ? (
        <KpiMessage icon={Receipt} title={t("empty.title")} body={t("empty.body")} />
      ) : (
        <div data-guide-id="kpi-versions" className="flex min-w-0 flex-col gap-4" aria-label={t("history")} role="group">
          {payments.data.map((payment, index) => (
            <VersionCard key={payment.version} payment={payment} startsOpen={index === 0} isNew={payment.version === justSaved} />
          ))}
        </div>
      )}
    </div>
  );
}

/** What saving would change, and the button to do it. */
function SaveCard({
  data,
  payments,
  justSaved,
  onSaved,
}: {
  data: PeriodKpiResponse;
  payments: KpiResource<KpiPayment[]>;
  justSaved: number | null;
  /** `listed`: it was found in the list of versions, so that list is already new. */
  onSaved: (version: number, listed: boolean) => void;
}) {
  const t = useTranslations("kpi.payments");
  const [asking, setAsking] = useState(false);
  const latest = payments.data?.[0] ?? null;
  const seen = Math.max(paidSummary(data.managers).version ?? 0, latest?.version ?? 0);
  const version = Math.max(seen, justSaved ?? 0) || null;
  const ready = data.managers.some((manager) => manager.kpi !== null);
  // Until the version just saved has been loaded, what is on screen still compares with the
  // one before it: that would offer to save the same thing twice.
  const unseen = justSaved !== null && justSaved > seen;
  // Compared with estimates nearly everybody "changed", and the server refuses to save them.
  const estimated = data.final_labor_unavailable;
  const moved = useMemo(() => (unseen || estimated ? [] : changesSince(data.managers, latest)), [unseen, estimated, data.managers, latest]);
  const canSave = ready && !unseen && !estimated && (version === null || moved.length > 0);
  // Newer numbers can show that there is nothing left to save.
  if (asking && !canSave) setAsking(false);

  return (
    <>
      <KpiCard
        key={estimated ? "estimated" : canSave ? "save" : "same"}
        aria-label={t("save")}
        data-guide-id="kpi-save"
        className={cn("flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-4 sm:p-5", KPI_ENTER)}
      >
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="flex items-center gap-2 font-heading text-xl leading-tight font-semibold text-balance">
            {estimated && <TriangleAlert className={cn("size-5 shrink-0", KPI_TEXT.amber)} aria-hidden />}
            {!estimated && version !== null && moved.length === 0 && <CheckCircle2 className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />}
            {estimated ? t("estimated") : version === null ? t("never") : moved.length > 0 ? t("changed", { count: moved.length, version }) : t("same", { version })}
          </h2>
          {moved.length > 0 && version !== null ? (
            <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1.5">
              {moved.slice(0, NAMES_SHOWN).map((person) => (
                <li key={person.user_id} className="wrap-anywhere">
                  {person.name} <Change {...person} />
                </li>
              ))}
              {moved.length > NAMES_SHOWN && <li className="text-muted-foreground">{t("more", { count: moved.length - NAMES_SHOWN })}</li>}
            </ul>
          ) : (
            <p className="mt-1 text-pretty text-muted-foreground">{estimated ? t("estimatedBody") : version === null ? (ready ? t("neverBody") : t("notReady")) : t("sameBody")}</p>
          )}
        </div>
        {canSave && (
          <Button className="h-12 w-full rounded-lg px-5.5 font-semibold sm:w-auto" onClick={() => setAsking(true)}>
            {t("saveAs", { version: (version ?? 0) + 1 })}
          </Button>
        )}
      </KpiCard>
      <ConfirmSave data={data} payments={payments} open={asking} version={version} onClose={() => setAsking(false)} onSaved={onSaved} />
    </>
  );
}

function Change({ kind, difference, before, now }: PaidChange) {
  const t = useTranslations("kpi.payments");
  if (kind === "moved" && difference !== null) return <KpiDelta value={difference} />;
  const words = kind === "added" ? t("newHere") : kind === "left" ? t("leftHere") : t("wasNow", { before: points(before), now: points(now) });
  return <span className="text-muted-foreground">{words}</span>;
}

function ConfirmSave({
  data,
  payments,
  open,
  version,
  onClose,
  onSaved,
}: {
  data: PeriodKpiResponse;
  payments: KpiResource<KpiPayment[]>;
  open: boolean;
  version: number | null;
  onClose: () => void;
  /** `listed`: it was found in the list of versions, so that list is already new. */
  onSaved: (version: number, listed: boolean) => void;
}) {
  const t = useTranslations("kpi.payments");
  const locale = useLocale();
  const errorText = useKpiErrorText();
  const { period, kpi } = useKpiManagement();
  const { busy, error, run, clearError } = useKpiWrite();
  /** After a save that was cut off: is it among the versions? */
  const [check, setCheck] = useState<"looking" | "missing" | "unknown" | null>(null);
  const next = (version ?? 0) + 1;
  const running = data.weeks.find((week) => !week.is_over);
  const lastDay = data.weeks[data.weeks.length - 1]?.week_end ?? "";
  const waiting = data.stores.reduce((sum, s) => sum + s.weeks.reduce((n, w) => n + w.disputes.filter((d) => d.status === "pending").length, 0), 0);
  // Only weeks that already have a score: a running week has its own warning.
  const noLabor = data.stores.filter((s) => s.weeks.some((w) => w.final_score !== null && laborOf(w) !== "final")).length;
  // Not reasons to refuse: things worth knowing before a version that can't be deleted.
  const warnings = [
    running && t("warnRunning", { date: shortDay(lastDay, locale) }),
    waiting > 0 && t("warnWaiting", { count: waiting }),
    noLabor > 0 && t("warnLabor", { count: noLabor }),
  ].filter((line): line is string => typeof line === "string");

  // What is saved is the KPI as the server has it now, so the warnings must be about now too.
  const { freshen } = kpi;
  useEffect(() => {
    if (open) freshen();
  }, [open, freshen]);

  const finish = (saved: number, listed: boolean) => {
    playSfx("success");
    toast.success(t("savedToast", { version: saved }));
    setCheck(null);
    clearError();
    onSaved(saved, listed);
    onClose();
  };

  /** A version can't be deleted, so Save opens again only once the versions were looked at. */
  const look = async () => {
    setCheck("looking");
    try {
      const newest = (await payments.latest(0))[0]?.version ?? 0;
      if (newest > (version ?? 0)) finish(newest, true);
      else setCheck("missing");
    } catch {
      setCheck("unknown");
    }
  };

  const save = async () => {
    let result: number | null = null;
    let cutOff = false;
    setCheck(null);
    const ok = await run(async () => {
      try {
        result = await kpiService.savePayment(period);
      } catch (err) {
        cutOff = toKpiError(err).mayHaveLanded;
        throw err;
      }
    });
    if (ok) finish(result ?? next, false);
    else if (cutOff) await look();
  };

  const close = () => {
    // An answer that is still unknown stays on screen when this opens again.
    if (check !== "unknown") {
      clearError();
      setCheck(null);
    }
    onClose();
  };
  const waitingFor = busy || check === "looking";

  return (
    <Dialog open={open} onOpenChange={(value) => !value && !waitingFor && close()}>
      <KpiDialogContent
        title={t("confirmTitle", { version: next, period: period.period })}
        description={version === null ? t("confirmFirst") : t("confirmBody", { version })}
        locked={waitingFor}
        className="sm:max-w-[460px]"
        footer={
          <>
            {error && (
              <KpiNotice tone="error" icon={TriangleAlert} role="alert">
                {/* Only one instruction: "try again" must not stand next to "check first". */}
                {check ? t(`check.${check}`) : errorText(error)}
              </KpiNotice>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" className={cn(KPI_CONTROL, "flex-1 bg-card sm:flex-none")} disabled={waitingFor} onClick={close}>
                {t("cancel")}
              </Button>
              {check === "unknown" ? (
                <Button className={cn(KPI_CONTROL, "flex-1 sm:flex-none")} onClick={() => void look()}>
                  {t("lookAgain")}
                </Button>
              ) : (
                <Button className={cn(KPI_CONTROL, "flex-1 sm:flex-none")} disabled={waitingFor || kpi.refreshing} onClick={() => void save()}>
                  {(waitingFor || kpi.refreshing) && <Loader2 className="animate-spin" aria-hidden />}
                  {t("confirm", { version: next })}
                </Button>
              )}
            </div>
          </>
        }
      >
        {warnings.length > 0 && (
          <KpiNotice tone="warning" icon={TriangleAlert} className="mb-2">
            <ul className="flex flex-col gap-1">
              {warnings.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </KpiNotice>
        )}
      </KpiDialogContent>
    </Dialog>
  );
}

const ROW =
  "@[640px]/kpi:grid @[640px]/kpi:grid-cols-[minmax(150px,1.6fr)_minmax(110px,1fr)_72px_72px_72px_80px] @[640px]/kpi:items-center @[640px]/kpi:gap-x-3";

/** One saved version. The newest is open; older ones open on a press. */
function VersionCard({ payment, startsOpen, isNew }: { payment: KpiPayment; startsOpen: boolean; isNew: boolean }) {
  const t = useTranslations("kpi.payments");
  const locale = useLocale();
  const positionName = usePositionName();
  const [open, setOpen] = useState(startsOpen);
  const cell = "hidden text-end tabular-nums @[640px]/kpi:block";
  return (
    <KpiCard
      aria-label={t("version", { version: payment.version })}
      className={cn(isNew && "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-3 motion-safe:duration-500")}
    >
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex w-full min-w-0 items-center gap-3 px-4 py-3.5 text-start outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <span className="text-lg leading-tight font-semibold">{t("version", { version: payment.version })}</span>
            <span className="text-sm wrap-anywhere text-muted-foreground">
              {payment.saved_by?.name
                ? t("savedBy", { name: payment.saved_by.name, date: momentDay(payment.saved_at, locale) })
                : momentDay(payment.saved_at, locale)}
            </span>
          </span>
          <ChevronDown className={cn("size-4.5 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
      </h2>
      {/* Folding by grid rows eases to the content's own height. */}
      <div className={cn("grid transition-[grid-template-rows] duration-300 ease-out", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!open}>
        <div className="min-h-0 overflow-hidden">
          <div aria-hidden className={cn("hidden border-t px-5 py-2.5 text-xs font-semibold text-muted-foreground", ROW)}>
            <span>{t("col.manager")}</span>
            <span>{t("col.position")}</span>
            <span className="text-end">{t("col.base")}</span>
            <span className="text-end">{t("col.flex")}</span>
            <span className="text-end">{t("col.bonus")}</span>
            <span className="text-end">{t("col.paid")}</span>
          </div>
          {payment.managers.length === 0 ? (
            <p className="border-t px-5 py-6 text-muted-foreground">{t("nobody")}</p>
          ) : (
            <ul>
              {payment.managers.map((manager) => (
                <li key={manager.user_id} className={cn("flex items-center gap-3 border-t px-4 py-2.5 sm:px-5", ROW)}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold wrap-anywhere">{manager.name}</span>
                    {/* Phone: the parts in one line under the name. */}
                    <span className="block text-xs text-muted-foreground tabular-nums @[640px]/kpi:hidden">
                      {t("parts", { base: points(manager.base), flex: points(manager.flex), bonus: points(manager.bonus) })}
                    </span>
                  </span>
                  <span className="hidden text-muted-foreground @[640px]/kpi:block">{positionName(manager.position)}</span>
                  <span className={cell}>
                    <span className="sr-only">{t("col.base")} </span>
                    {points(manager.base)}
                  </span>
                  <span className={cell}>
                    <span className="sr-only">{t("col.flex")} </span>
                    {points(manager.flex)}
                  </span>
                  <span className={cell}>
                    <span className="sr-only">{t("col.bonus")} </span>
                    {points(manager.bonus)}
                  </span>
                  <strong className="shrink-0 text-end text-lg tabular-nums @[640px]/kpi:text-sm">
                    <span className="sr-only">{t("col.paid")} </span>
                    {points(manager.kpi)}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </KpiCard>
  );
}
