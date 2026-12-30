"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DiscardChangesDialog } from "@/components/maintenance-technicians/discard-changes-dialog";
import { describedBy, FormField } from "@/components/maintenance-technicians/form-field";
import { getTicketsFieldErrors } from "@/lib/api/maintenance-tickets-errors";
import { MaintenanceTicketsError } from "@/lib/api/maintenance-error";
import { maintenanceStoreProfileService } from "@/lib/hooks/use-maintenance-store-profile";
import { PhotoPicker } from "./photo-picker";

/** The store's photo and address. Mounted only while open. */
export function StoreDetailsDialog({
  store,
  name,
  address,
  photoUrl,
  onClose,
  onSaved,
}: {
  store: string;
  name: string;
  address: string | null;
  photoUrl: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("maintenanceSystem");
  const [where, setWhere] = useState(address ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dirty = where.trim() !== (address ?? "") || files.length > 0 || removed;

  function requestClose() {
    if (busy) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      await maintenanceStoreProfileService.updateStore(store, {
        address: where.trim(),
        ...(files[0] ? { photo: files[0] } : removed ? { removePhoto: true } : {}),
      });
      await onSaved();
      toast.success(t("common.saved"));
      onClose();
    } catch (err) {
      const fields = getTicketsFieldErrors(err);
      setErrors(fields);
      if (!Object.keys(fields).length) setFormError(err instanceof MaintenanceTicketsError ? err.message : t("common.saveError"));
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open onOpenChange={(next) => !next && requestClose()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("storeProfile.editTitle", { name })}</DialogTitle>
            <DialogDescription>{t("storeProfile.storeDetailsHelp")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4" noValidate>
            <FormField id="store-photo" label={t("storeProfile.storePhoto")} error={errors.photo}>
              <PhotoPicker
                id="store-photo"
                wide
                files={files}
                onChange={setFiles}
                currentUrl={removed ? null : photoUrl}
                onRemoveCurrent={() => setRemoved(true)}
              />
            </FormField>
            <FormField id="store-address" label={t("storeProfile.address")} help={t("storeProfile.addressHelp")} error={errors.address}>
              <Input
                id="store-address"
                dir="auto"
                value={where}
                onChange={(e) => setWhere(e.target.value)}
                placeholder={t("storeProfile.addressExample")}
                autoComplete="off"
                aria-invalid={Boolean(errors.address)}
                aria-describedby={describedBy("store-address", errors.address)}
              />
            </FormField>
            {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={requestClose} disabled={busy}>{t("common.cancel")}</Button>
              <Button type="submit" disabled={busy || !dirty}>
                {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {busy ? t("common.saving") : t("common.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <DiscardChangesDialog open={confirmDiscard} onKeepEditing={() => setConfirmDiscard(false)} onDiscard={onClose} />
    </>
  );
}
