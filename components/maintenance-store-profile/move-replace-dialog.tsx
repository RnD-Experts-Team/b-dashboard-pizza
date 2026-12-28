"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/shared/searchable-select";
import { DiscardChangesDialog } from "@/components/maintenance-technicians/discard-changes-dialog";
import { describedBy, FormField } from "@/components/maintenance-technicians/form-field";
import type { StoreNumberOption } from "@/components/maintenance-technicians/use-store-options";
import { getTicketsFieldErrors } from "@/lib/api/maintenance-tickets-errors";
import { MaintenanceTicketsError } from "@/lib/api/maintenance-error";
import { maintenanceStoreProfileService } from "@/lib/hooks/use-maintenance-store-profile";

const today = () => format(new Date(), "yyyy-MM-dd");

/** "Move to another store" or "Mark as replaced": both end this stay on a date. */
export function MoveReplaceDialog({
  mode,
  store,
  unitId,
  unitName,
  stores,
  onClose,
  onDone,
}: {
  /** null = closed. */
  mode: "move" | "replace" | null;
  store: string;
  unitId: number;
  unitName: string;
  stores: StoreNumberOption[];
  onClose: () => void;
  onDone: (mode: "move" | "replace", target: string, date: string) => void;
}) {
  const t = useTranslations("maintenanceSystem");
  const [target, setTarget] = useState("");
  const [date, setDate] = useState(today);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!mode) return;
    setTarget("");
    setDate(today());
    setErrors({});
    setFormError(null);
  }, [mode]);

  const others = useMemo(() => stores.filter((s) => s.value !== store), [stores, store]);

  function requestClose() {
    if (busy) return;
    if (target || date !== today()) setConfirmDiscard(true);
    else onClose();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!mode) return;
    const required: Record<string, string> = {};
    if (mode === "move" && !target) required.store = t("storeProfile.pickStore");
    if (!date) required.date = t("storeProfile.dateRequired");
    setErrors(required);
    setFormError(null);
    if (Object.keys(required).length) return;
    setBusy(true);
    try {
      if (mode === "move") await maintenanceStoreProfileService.moveUnit(store, unitId, target, date);
      else await maintenanceStoreProfileService.replaceUnit(store, unitId, date);
      toast.success(t("common.saved"));
      onDone(mode, target, date);
    } catch (err) {
      const fields = getTicketsFieldErrors(err);
      setErrors(fields);
      if (!fields.date && !fields.store) {
        setFormError(err instanceof MaintenanceTicketsError ? err.message : t("common.saveError"));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open={mode !== null} onOpenChange={(next) => !next && requestClose()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t(mode === "replace" ? "storeProfile.replaceTitle" : "storeProfile.moveTitle", { name: unitName })}</DialogTitle>
            <DialogDescription>{t(mode === "replace" ? "storeProfile.replaceHelp" : "storeProfile.moveHelp")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4" noValidate>
            {mode === "move" && (
              <FormField id="move-store" label={t("storeProfile.newStore")} required error={errors.store}>
                <SearchableSelect
                  id="move-store"
                  options={others}
                  value={target}
                  onChange={setTarget}
                  placeholder={t("storeProfile.pickStore")}
                  searchPlaceholder={t("storeProfile.searchStore")}
                  emptyText={t("payments.noMatches")}
                  className="w-full"
                />
              </FormField>
            )}
            <FormField id="stay-date" label={t(mode === "replace" ? "storeProfile.replacedOn" : "storeProfile.movedOn")} required error={errors.date}>
              <Input
                id="stay-date"
                type="date"
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-invalid={Boolean(errors.date)}
                aria-describedby={describedBy("stay-date", errors.date)}
              />
            </FormField>
            {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={requestClose} disabled={busy}>{t("common.cancel")}</Button>
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {t(mode === "replace" ? "storeProfile.markReplaced" : "storeProfile.move")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <DiscardChangesDialog
        open={confirmDiscard}
        onKeepEditing={() => setConfirmDiscard(false)}
        onDiscard={() => {
          setConfirmDiscard(false);
          onClose();
        }}
      />
    </>
  );
}
