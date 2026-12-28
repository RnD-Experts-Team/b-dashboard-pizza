"use client";

import { useRef, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getTicketsFieldErrors } from "@/lib/api/maintenance-tickets-errors";
import { MaintenanceTicketsError } from "@/lib/api/maintenance-error";
import { maintenanceStoreProfileService } from "@/lib/hooks/use-maintenance-store-profile";
import type { PhotoType, UnitPhoto } from "@/types/maintenance-system";
import { ConfirmDialog } from "./states";

const KINDS: readonly PhotoType[] = ["full_view", "serial_tag", "connections", "additional"];
const MAX_BYTES = 10 * 1024 * 1024;

/** The unit's photos by kind: add several, view full size, delete. */
export function UnitPhotos({
  store,
  unitId,
  photos,
  canAdd,
  canRemove,
  onChanged,
}: {
  store: string;
  unitId: number;
  photos: UnitPhoto[];
  canAdd: boolean;
  canRemove: boolean;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations("maintenanceSystem");
  const [viewing, setViewing] = useState<UnitPhoto | null>(null);
  const [deleting, setDeleting] = useState<UnitPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<PhotoType | null>(null);
  const [errors, setErrors] = useState<Partial<Record<PhotoType, string>>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const kindRef = useRef<PhotoType>("full_view");

  const message = (err: unknown) =>
    Object.values(getTicketsFieldErrors(err))[0] ?? (err instanceof MaintenanceTicketsError ? err.message : t("common.saveError"));

  async function upload(files: File[]) {
    const kind = kindRef.current;
    if (!files.length) return;
    if (files.some((f) => f.size > MAX_BYTES)) {
      setErrors({ [kind]: t("storeProfile.photoTooBig") });
      return;
    }
    setErrors({});
    setUploading(kind);
    try {
      await maintenanceStoreProfileService.addPhotos(store, unitId, kind, files);
      await onChanged();
      toast.success(t("common.saved"));
    } catch (err) {
      setErrors({ [kind]: message(err) });
    } finally {
      setUploading(null);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await maintenanceStoreProfileService.deletePhoto(store, unitId, deleting.id);
      await onChanged();
      setDeleting(null);
      setViewing(null);
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  }

  const kindOf = (p: UnitPhoto): PhotoType => p.photoType ?? "additional";

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 shadow-sm">
      <h2 className="font-heading text-base font-semibold">{t("common.photos")}</h2>
      {!canAdd && photos.length === 0 && <p className="text-sm text-muted-foreground">{t("storeProfile.noPhotos")}</p>}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void upload(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {KINDS.map((kind) => {
        const mine = photos.filter((p) => kindOf(p) === kind);
        if (!canAdd && mine.length === 0) return null;
        return (
          <div key={kind} className="space-y-1.5 border-t pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium">{t(`storeProfile.photoKinds.${kind}`)}</h3>
              {canAdd && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={uploading !== null}
                  onClick={() => {
                    kindRef.current = kind;
                    inputRef.current?.click();
                  }}
                >
                  {uploading === kind ? (
                    <Loader2 className="me-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                  )}
                  {t("common.addPhotos")}
                </Button>
              )}
            </div>
            {mine.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {mine.map((photo) => (
                  <li key={photo.id}>
                    <button
                      type="button"
                      onClick={() => setViewing(photo)}
                      className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={t("storeProfile.openPhoto", { name: photo.originalName })}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- upload URLs from the API, any host */}
                      <img src={photo.url} alt={photo.originalName} loading="lazy" className="h-20 w-20 rounded-md border object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {errors[kind] && <p role="alert" className="text-xs font-medium text-destructive">{errors[kind]}</p>}
          </div>
        );
      })}

      <Dialog open={viewing !== null} onOpenChange={(next) => !next && setViewing(null)}>
        <DialogContent className="max-h-[95dvh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="pe-6 text-start break-all">{viewing?.originalName}</DialogTitle>
          </DialogHeader>
          {viewing && (
            // eslint-disable-next-line @next/next/no-img-element -- upload URLs from the API, any host
            <img src={viewing.url} alt={viewing.originalName} className="max-h-[70dvh] w-full object-contain" />
          )}
          {canRemove && viewing && (
            <Button variant="outline" className="justify-self-start text-destructive" onClick={() => setDeleting(viewing)}>
              <Trash2 className="me-2 h-4 w-4" aria-hidden="true" />
              {t("storeProfile.deletePhoto")}
            </Button>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        title={t("storeProfile.deletePhoto")}
        body={t("storeProfile.deletePhotoBody")}
        confirmLabel={t("common.delete")}
        destructive
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void remove()}
      />
    </section>
  );
}
