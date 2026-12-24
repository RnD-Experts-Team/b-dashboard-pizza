"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { User, UserPlus, CalendarDays, Clock, ClipboardList, CheckCheck } from "lucide-react";
import { HiringDecisionActions } from "@/components/hiring/hiring-decision-actions";
import { DecisionMeta, HiringDecisionHistory } from "@/components/hiring/hiring-decision-history";
import { hiringService } from "@/lib/api/services/hiring.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import {
  decisionHistory,
  hiredEmployeeIds,
  hiringProgress,
  isHiringRequestOpen,
  rejectionOf,
  wasClosedEarly,
  type HiringProgress,
} from "@/lib/hiring/request-progress";
import type { StoreRequest, StoreRequestEmployee } from "@/types/hiring.types";

const STATUS_KEYS = ["pending", "completed", "rejected"] as const;
/** `open_availability` and `weekends` only come from old requests. */
const AVAILABILITY_KEYS = ["weekday", "weekend", "weekends", "open_availability"] as const;

/** The translation key for a server word, or null for a word we don't know. */
function knownKey<K extends string>(keys: readonly K[], value: string): K | null {
  return keys.find((key) => key === value.toLowerCase()) ?? null;
}

function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("hiringRequests.status");
  const key = knownKey(STATUS_KEYS, status);
  return (
    <Badge
      variant={key === "rejected" ? "destructive" : "secondary"}
      className="capitalize text-xs"
    >
      {key ? t(key) : status}
    </Badge>
  );
}

function SectionTitle({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
      <Icon className="h-4 w-4 text-muted-foreground" />
      {label}
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm">{value ?? "—"}</span>
    </div>
  );
}

/** How the request stands: status, "1 of 3 hired", and why it was rejected. */
function RequestSummary({
  request,
  progress,
}: {
  request: StoreRequest;
  progress: HiringProgress;
}) {
  const t = useTranslations("hiringRequests");
  const rejection = rejectionOf(request);
  const filled =
    progress.needed > 0 ? Math.min(100, (progress.hired / progress.needed) * 100) : 0;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={request.workflow_status} />
        {wasClosedEarly(request) && (
          <Badge variant="outline" className="text-xs">
            {t("decisions.closed")}
          </Badge>
        )}
        <span className="ms-auto text-sm font-medium tabular-nums">
          {t("progress", { hired: progress.hired, needed: progress.needed })}
        </span>
      </div>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${filled}%` }} />
      </div>

      {rejection && (
        <div className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/10 p-3">
          <p className="text-sm font-semibold text-destructive">{t("rejection.title")}</p>
          <p dir="auto" className="whitespace-pre-wrap break-words text-sm">
            {rejection.notes ?? t("rejection.noReason")}
          </p>
          <DecisionMeta entry={rejection} />
        </div>
      )}
    </section>
  );
}

interface HiringRequestSheetProps {
  request: StoreRequest | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Reloads the list; false when this request could not be brought up to date. */
  onRefresh: () => Promise<boolean>;
}

export function HiringRequestSheet({
  request,
  open,
  onOpenChange,
  onRefresh,
}: HiringRequestSheetProps) {
  const t = useTranslations("hiringRequests");
  const hr = request?.hiring_request ?? null;
  const { canAccessRoute, overviewStores } = useAuthStore();

  // Prefer the store_number embedded in the row; fall back to overviewStores lookup by numeric store_id.
  const rowStoreNumber =
    hr?.store?.store_number ??
    overviewStores?.find((s) => request && Number(s.id) === request.store_id)?.storeId ??
    "";

  // The permission is held per store: ask for the store this request belongs to.
  const requestStoreId =
    overviewStores?.find((s) => s.storeId === rowStoreNumber)?.id ??
    (request ? String(request.store_id) : undefined);
  const canCompleteHiring = canAccessRoute({
    service: "Hiring",
    method: "POST",
    path: "/v1/stores/*/hiring-requests/*/decision",
    storeId: requestStoreId,
  });

  const [employees, setEmployees] = useState<StoreRequestEmployee[]>([]);
  const [employeesLoading, setEmployeesLoading] = useState(false);

  useEffect(() => {
    if (!open || !rowStoreNumber) return;
    let cancelled = false;
    // Never offer another store's people while this list loads, or if it fails.
    setEmployees([]);
    setEmployeesLoading(true);
    const controller = new AbortController();
    hiringService
      .getStoreEmployees(rowStoreNumber, controller.signal)
      .then((list) => { if (!cancelled) setEmployees(list); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setEmployeesLoading(false); });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, rowStoreNumber]);

  const progress = request ? hiringProgress(request) : null;
  const history = request ? decisionHistory(request) : [];
  const alreadyHired = request ? hiredEmployeeIds(request) : new Set<number>();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader className="pb-4">
          <SheetTitle>{t("title", { id: String(request?.id ?? "") })}</SheetTitle>
          <SheetDescription>{t("description")}</SheetDescription>
        </SheetHeader>

        {request && hr && progress && (
          <div className="space-y-6 p-4 text-sm">
            <RequestSummary request={request} progress={progress} />

            {/* ── Overview ── */}
            <Separator />
            <section className="space-y-3">
              <SectionTitle icon={CalendarDays} label={t("overview")} />
              <div className="grid grid-cols-2 gap-3">
                <DetailRow
                  label={t("requestDate")}
                  value={
                    request.requested_at
                      ? new Date(request.requested_at).toLocaleDateString()
                      : "—"
                  }
                />
                <DetailRow label={t("employeesNeeded")} value={progress.needed} />
                {hr.final_notes && (
                  <div className="col-span-2">
                    <DetailRow label={t("notes")} value={hr.final_notes} />
                  </div>
                )}
              </div>
            </section>

            {/* ── Requested By ── */}
            {hr.user && (
              <>
                <Separator />
                <section className="space-y-3">
                  <SectionTitle icon={UserPlus} label={t("requestedBy")} />
                  <div className="grid grid-cols-2 gap-3">
                    <DetailRow label={t("name")} value={hr.user.name} />
                    <DetailRow label={t("email")} value={hr.user.email} />
                  </div>
                </section>
              </>
            )}

            {/* ── Candidates ── */}
            <Separator />
            <section className="space-y-3">
              <SectionTitle icon={User} label={t("candidates", { count: hr.candidates.length })} />
              {hr.candidates.length === 0 ? (
                <p className="text-muted-foreground text-xs">{t("noCandidates")}</p>
              ) : (
                <div className="space-y-2">
                  {hr.candidates.map((c) => (
                    <div key={c.id} className="rounded-lg border p-3 space-y-1">
                      <span className="font-medium">{c.name}</span>
                      <div className="text-xs text-muted-foreground space-y-0.5">
                        <p>{c.email}</p>
                        {c.phone && <p>{c.phone}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* ── Positions ── */}
            <Separator />
            <section className="space-y-3">
              <SectionTitle
                icon={UserPlus}
                label={t("positions", { count: hr.positions.length })}
              />
              {hr.positions.length === 0 ? (
                <p className="text-muted-foreground text-xs">{t("noPositions")}</p>
              ) : (
                <div className="space-y-2">
                  {hr.positions.map((p) => {
                    const availability = knownKey(AVAILABILITY_KEYS, p.availability_type);
                    return (
                      <div key={p.id} className="rounded-lg border p-3 space-y-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                            {p.shift_type}
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {availability ? t(`availability.${availability}`) : p.availability_type}
                          </Badge>
                        </div>
                        {p.notes && (
                          <p className="text-xs italic text-foreground/70">
                            {t("positionNote", { note: p.notes })}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* ── Decisions ── */}
            {history.length > 0 && (
              <>
                <Separator />
                <section className="space-y-3">
                  <SectionTitle icon={ClipboardList} label={t("history")} />
                  <HiringDecisionHistory entries={history} />
                </section>
              </>
            )}

            {/* ── Hire / reject / close early (pending) ── */}
            {isHiringRequestOpen(request) && canCompleteHiring && (
              <>
                <Separator />
                <section className="space-y-4">
                  <SectionTitle icon={CheckCheck} label={t("hire.title")} />
                  <HiringDecisionActions
                    key={request.id}
                    requestId={hr.id}
                    storeNumber={rowStoreNumber}
                    progress={progress}
                    employees={employees.filter((e) => !alreadyHired.has(e.id))}
                    employeesLoading={employeesLoading}
                    onRefresh={onRefresh}
                    onClose={() => onOpenChange(false)}
                  />
                </section>
              </>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
