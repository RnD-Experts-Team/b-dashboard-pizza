"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  hiringService,
  type HiringDecisionPayload,
} from "@/lib/api/services/hiring.service";
import { decisionErrorText, type HiringProgress } from "@/lib/hiring/request-progress";
import type { StoreRequestEmployee } from "@/types/hiring.types";

const NOTES_MAX = 2000;

interface HiringDecisionActionsProps {
  requestId: number;
  storeNumber: string;
  progress: HiringProgress;
  /** Everyone at the store, minus those already hired for this request. */
  employees: StoreRequestEmployee[];
  employeesLoading: boolean;
  /** Reloads the list; false when this request could not be brought up to date. */
  onRefresh: () => Promise<boolean>;
  onClose: () => void;
}

/**
 * What can be done with a pending request: hire some or all of the people, and
 * end it — reject while nobody was hired, close early once somebody was.
 */
export function HiringDecisionActions({
  requestId,
  storeNumber,
  progress,
  employees,
  employeesLoading,
  onRefresh,
  onClose,
}: HiringDecisionActionsProps) {
  const t = useTranslations("hiringRequests");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [endDialog, setEndDialog] = useState<"reject" | "close" | null>(null);

  // The sheet can be closed, or moved to another request, while a call runs.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const endKind = progress.hired > 0 ? "close" : "reject";

  async function submit(payload: HiringDecisionPayload, success: string): Promise<boolean> {
    if (!storeNumber || isSubmitting) return false;
    setIsSubmitting(true);
    try {
      await hiringService.submitHiringDecision(storeNumber, requestId, payload);
      toast.success(success);
      const refreshed = await onRefresh();
      // Never leave the old numbers on screen after a decision was saved.
      if (!refreshed && mountedRef.current) onClose();
      return true;
    } catch (err) {
      toast.error(decisionErrorText(err, t("errors.unconfirmed")));
      // A timed-out decision may be saved, and a refusal often means that
      // somebody else decided first: show how the request stands now.
      await onRefresh();
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <HireForm
        remaining={progress.remaining}
        employees={employees}
        employeesLoading={employeesLoading}
        isSubmitting={isSubmitting}
        onHire={(ids) =>
          submit(
            { decision: "hired", number_hired: ids.length, employee_ids: ids },
            t("hire.success", { count: ids.length }),
          )
        }
      />

      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={isSubmitting}
        onClick={() => setEndDialog(endKind)}
      >
        {t(`${endKind}.action`)}
      </Button>

      {/* When somebody is hired in the meantime, rejecting turns into closing
          early: the box closes rather than change its meaning under the user. */}
      <EndRequestDialog
        key={endKind}
        kind={endKind}
        progress={progress}
        open={endDialog === endKind}
        onOpenChange={(open) => setEndDialog(open ? endKind : null)}
        isSubmitting={isSubmitting}
        onConfirm={(notes) =>
          endKind === "reject"
            ? submit({ decision: "rejected", notes }, t("reject.success"))
            : submit(
                { decision: "closed", ...(notes ? { notes } : {}) },
                t("close.success"),
              )
        }
      />
    </div>
  );
}

/* ── Hire ── */

function HireForm({
  remaining,
  employees,
  employeesLoading,
  isSubmitting,
  onHire,
}: {
  remaining: number;
  employees: StoreRequestEmployee[];
  employeesLoading: boolean;
  isSubmitting: boolean;
  onHire: (ids: number[]) => Promise<boolean>;
}) {
  const t = useTranslations("hiringRequests");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState("");

  // Read through the list, so somebody hired in the meantime drops out.
  const selected = employees.filter((employee) => selectedIds.has(employee.id));
  const atCap = selected.length >= remaining;

  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? employees.filter((employee) =>
        `${employee.first_name} ${employee.last_name}`.toLowerCase().includes(needle),
      )
    : employees;

  function toggle(id: number) {
    const next = new Set(selected.map((employee) => employee.id));
    if (next.has(id)) next.delete(id);
    else if (!atCap) next.add(id);
    setSelectedIds(next);
  }

  async function handleHire() {
    if (selected.length === 0 || selected.length > remaining) return;
    const hired = await onHire(selected.map((employee) => employee.id));
    if (hired) {
      setSelectedIds(new Set());
      setQuery("");
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm">
        {t("hire.select")}{" "}
        <span className="text-muted-foreground">
          {t("hire.selected", { selected: selected.length, remaining })}
        </span>
      </p>

      {!employeesLoading && employees.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="ps-9"
            placeholder={t("hire.search")}
            aria-label={t("hire.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}

      {employeesLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t("hire.loading")}
        </div>
      ) : employees.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{t("hire.none")}</p>
      ) : (
        <div className="max-h-48 divide-y overflow-y-auto rounded-lg border">
          {filtered.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">{t("hire.noMatch")}</p>
          ) : (
            filtered.map((employee) => {
              const isSelected = selectedIds.has(employee.id);
              const disabled = isSubmitting || (!isSelected && atCap);
              return (
                <label
                  key={employee.id}
                  className={`flex items-center gap-3 px-3 py-2.5 ${
                    disabled
                      ? "cursor-not-allowed opacity-40"
                      : "cursor-pointer hover:bg-muted/50"
                  }`}
                >
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => toggle(employee.id)}
                    disabled={disabled}
                  />
                  <span className="text-sm">
                    {employee.first_name} {employee.last_name}
                  </span>
                </label>
              );
            })
          )}
        </div>
      )}

      <Button
        type="button"
        className="w-full"
        onClick={handleHire}
        disabled={isSubmitting || selected.length === 0 || selected.length > remaining}
      >
        {isSubmitting ? t("submitting") : t("hire.action", { count: selected.length })}
      </Button>
    </div>
  );
}

/* ── Reject / close early ── */

function EndRequestDialog({
  kind,
  progress,
  open,
  onOpenChange,
  isSubmitting,
  onConfirm,
}: {
  kind: "reject" | "close";
  progress: HiringProgress;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  onConfirm: (notes: string) => Promise<boolean>;
}) {
  const t = useTranslations("hiringRequests");
  const [notes, setNotes] = useState("");
  const reasonRequired = kind === "reject";
  const canConfirm = !isSubmitting && (!reasonRequired || notes.trim() !== "");

  function handleOpenChange(next: boolean) {
    if (isSubmitting) return;
    if (!next) setNotes("");
    onOpenChange(next);
  }

  async function handleConfirm() {
    if (!canConfirm) return;
    // A refusal keeps the box open, with the reason as typed.
    if (await onConfirm(notes.trim())) {
      setNotes("");
      onOpenChange(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t(`${kind}.title`)}</AlertDialogTitle>
          <AlertDialogDescription>
            {t(`${kind}.description`, { hired: progress.hired, needed: progress.needed })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2">
          <Label htmlFor="hiring-decision-notes">
            {t(`${kind}.reason`)}
            {reasonRequired && <span className="text-destructive">*</span>}
          </Label>
          <Textarea
            id="hiring-decision-notes"
            dir="auto"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={NOTES_MAX}
            rows={4}
            required={reasonRequired}
            disabled={isSubmitting}
          />
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSubmitting}>{t("cancel")}</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            onClick={handleConfirm}
            disabled={!canConfirm}
          >
            {isSubmitting ? t("submitting") : t(`${kind}.confirm`)}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
