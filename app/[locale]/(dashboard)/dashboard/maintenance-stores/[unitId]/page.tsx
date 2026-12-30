"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRightLeft, Pencil, Replace, Trash2, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { PizzaLoader } from "@/components/shared/pizza-loader";
import { useStoreNumberOptions } from "@/components/maintenance-technicians/use-store-options";
import { EquipmentFormDialog } from "@/components/maintenance-store-profile/equipment-form-dialog";
import { MoveReplaceDialog } from "@/components/maintenance-store-profile/move-replace-dialog";
import { ConfirmDialog, EquipmentStatusChip, ListSkeleton } from "@/components/maintenance-store-profile/states";
import { UnitHistory } from "@/components/maintenance-store-profile/unit-history";
import { UnitPhotos } from "@/components/maintenance-store-profile/unit-photos";
import { useStorePermissions } from "@/components/maintenance-store-profile/use-store-permissions";
import { MaintenanceTicketsError } from "@/lib/api/maintenance-error";
import { useAuthStore } from "@/lib/auth/auth.store";
import { maintenanceStoreProfileService, useEquipmentUnit } from "@/lib/hooks/use-maintenance-store-profile";
import { formatDateOnly } from "@/lib/utils/date-display";

/** `/dashboard/maintenance-stores/{unit}?store=NUMBER` — one machine and its issue history. */
function EquipmentUnitPage() {
  const t = useTranslations("maintenanceSystem");
  const params = useParams();
  const router = useRouter();
  const locale = (params?.locale as string) ?? "en";
  const unitId = Number(params?.unitId) || null;
  const store = useSearchParams().get("store");

  const stores = useStoreNumberOptions();
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const can = useStorePermissions(overviewStores?.find((s) => s.storeId === store)?.id);
  const { unit, isLoading, error, refresh } = useEquipmentUnit(store, unitId);

  const [editing, setEditing] = useState(false);
  const [stayAction, setStayAction] = useState<"move" | "replace" | null>(null);
  const [offerNew, setOfferNew] = useState(false);
  /** The day the new one starts, so it does not list the old one's issues. */
  const [replacedOn, setReplacedOn] = useState<string | null>(null);
  const [addingNew, setAddingNew] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const listHref = `/${locale}/dashboard/maintenance-stores${store ? `?store=${encodeURIComponent(store)}` : ""}`;
  const hrefAt = (number: string, id: number) => `/${locale}/dashboard/maintenance-stores/${id}?store=${encodeURIComponent(number)}`;
  const storeLabel = (number: string) => stores.find((s) => s.value === number)?.label ?? number;

  if (isLoading) return <ListSkeleton />;

  if (!store || !unit) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("storeProfile.title")} />
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
          <AlertCircle className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="max-w-sm text-sm text-muted-foreground">{error?.message ?? t("storeProfile.notFound")}</p>
          <div className="flex gap-2">
            <Button variant="outline" asChild><Link href={listHref}>{t("storeProfile.back")}</Link></Button>
            {error?.retryable && <Button onClick={() => void refresh()}>{t("common.retry")}</Button>}
          </div>
        </div>
      </div>
    );
  }

  const openStay = unit.stays.find((s) => !s.toDate);
  const currentStore = openStay?.storeNumber ?? unit.stays[unit.stays.length - 1]?.storeNumber ?? store;
  // Changes are made only from the store the unit is at.
  const here = currentStore === store;

  async function remove() {
    if (!store || !unit) return;
    setDeleting(true);
    try {
      await maintenanceStoreProfileService.deleteUnit(store, unit.id);
      toast.success(t("storeProfile.deleted", { name: unit.name }));
      router.push(listHref);
    } catch (err) {
      toast.error(err instanceof MaintenanceTicketsError ? err.message : t("common.saveError"));
      setDeleting(false);
    }
  }

  /** Marked replaced by mistake: the backend reopens its stay. */
  async function undoReplaced() {
    if (!store || !unit) return;
    setUndoing(true);
    try {
      await maintenanceStoreProfileService.updateUnit(store, unit.id, { status: "active" });
      toast.success(t("storeProfile.undoReplacedDone", { name: unit.name }));
      await refresh();
    } catch (err) {
      toast.error(err instanceof MaintenanceTicketsError ? err.message : t("common.saveError"));
    } finally {
      setUndoing(false);
    }
  }

  const details: [string, string | null][] = [
    [t("storeProfile.type"), unit.type.name],
    [t("storeProfile.group"), unit.group.name],
    [t("storeProfile.manufacturer"), unit.manufacturer],
    [t("storeProfile.modelNumber"), unit.modelNumber],
    [t("storeProfile.serialNumber"), unit.serialNumber],
    [t("storeProfile.location"), unit.locationInStore],
    [t("storeProfile.installedOn"), unit.installedOn && formatDateOnly(unit.installedOn)],
    [t("storeProfile.warrantyUntil"), unit.warrantyUntil && formatDateOnly(unit.warrantyUntil)],
    ...unit.details.map((d): [string, string | null] => [d.name, d.value]),
  ];

  return (
    <div className="space-y-6">
      <Link href={listHref} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("storeProfile.back")}
      </Link>

      <PageHeader title={unit.name} description={`${unit.type.name} · ${storeLabel(currentStore)}`}>
        <EquipmentStatusChip status={unit.status} />
        {here && can.edit && (
          <Button onClick={() => setEditing(true)}>
            <Pencil className="me-2 h-4 w-4" aria-hidden="true" />
            {t("common.edit")}
          </Button>
        )}
        {here && openStay && can.move && (
          <Button variant="outline" onClick={() => setStayAction("move")}>
            <ArrowRightLeft className="me-2 h-4 w-4" aria-hidden="true" />
            {t("storeProfile.moveAction")}
          </Button>
        )}
        {here && openStay && can.replace && (
          <Button variant="outline" onClick={() => setStayAction("replace")}>
            <Replace className="me-2 h-4 w-4" aria-hidden="true" />
            {t("storeProfile.markReplaced")}
          </Button>
        )}
        {here && unit.status.value === "replaced" && can.edit && (
          <Button variant="outline" onClick={() => void undoReplaced()} disabled={undoing}>
            <Undo2 className="me-2 h-4 w-4" aria-hidden="true" />
            {t("storeProfile.undoReplaced")}
          </Button>
        )}
        {here && can.remove && (
          <Button variant="ghost" className="text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="me-2 h-4 w-4" aria-hidden="true" />
            {t("common.delete")}
          </Button>
        )}
      </PageHeader>

      {!here && (
        <p role="status" className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
          {t("storeProfile.nowAt", { store: storeLabel(currentStore) })}{" "}
          {stores.some((s) => s.value === currentStore) && (
            <Link href={hrefAt(currentStore, unit.id)} className="font-medium text-primary hover:underline">
              {t("storeProfile.openThere")}
            </Link>
          )}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <UnitHistory key={unit.type.id} store={store} unit={unit} showCosts={can.costs} />

        <div className="min-w-0 space-y-6">
          <UnitPhotos
            store={store}
            unitId={unit.id}
            photos={unit.photos}
            canAdd={here && can.addPhotos}
            canRemove={here && can.removePhotos}
            onChanged={refresh}
          />

          <section className="rounded-xl border bg-card p-4 shadow-sm">
            <h2 className="mb-3 font-heading text-base font-semibold">{t("storeProfile.details")}</h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              {details.map(([label, value], i) => (
                <div key={i} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="break-words">{value || "—"}</dd>
                </div>
              ))}
              {unit.notes && (
                <div className="col-span-2">
                  <dt className="text-xs text-muted-foreground">{t("common.notes")}</dt>
                  <dd className="whitespace-pre-line break-words">{unit.notes}</dd>
                </div>
              )}
            </dl>
          </section>

          {unit.stays.length > 1 && (
            <section className="rounded-xl border bg-card p-4 shadow-sm">
              <h2 className="mb-2 font-heading text-base font-semibold">{t("storeProfile.stays")}</h2>
              <ul className="max-h-64 divide-y overflow-y-auto text-sm">
                {unit.stays.map((stay, i) => (
                  <li key={i} className="py-2">
                    {stay.storeNumber !== store && stores.some((s) => s.value === stay.storeNumber) ? (
                      <Link href={hrefAt(stay.storeNumber, unit.id)} className="font-medium text-primary hover:underline">
                        {storeLabel(stay.storeNumber)}
                      </Link>
                    ) : (
                      <p className="font-medium">{storeLabel(stay.storeNumber)}</p>
                    )}
                    <p className="text-muted-foreground">
                      {stay.fromDate ? formatDateOnly(stay.fromDate) : t("storeProfile.beforeRecords")}
                      {" – "}
                      {stay.toDate ? formatDateOnly(stay.toDate) : t("storeProfile.now")}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <EquipmentFormDialog open={editing} store={store} unit={unit} onOpenChange={setEditing} onSaved={() => void refresh()} />
      <EquipmentFormDialog
        open={addingNew}
        store={store}
        unit={null}
        canAddPhotos={can.addPhotos}
        typeId={unit.type.id}
        installedOn={replacedOn}
        onOpenChange={setAddingNew}
        onSaved={(saved) => router.push(hrefAt(store, saved.id))}
      />
      <MoveReplaceDialog
        mode={stayAction}
        store={store}
        unitId={unit.id}
        unitName={unit.name}
        stores={stores}
        onClose={() => setStayAction(null)}
        onDone={(mode, target, date) => {
          setStayAction(null);
          if (mode === "move") {
            router.push(hrefAt(target, unit.id));
          } else {
            void refresh();
            setReplacedOn(date);
            if (can.add) setOfferNew(true);
          }
        }}
      />
      <ConfirmDialog
        open={offerNew}
        title={t("storeProfile.offerNewTitle")}
        body={t("storeProfile.offerNewBody", { type: unit.type.name })}
        confirmLabel={t("storeProfile.addEquipment")}
        cancelLabel={t("storeProfile.notNow")}
        onCancel={() => setOfferNew(false)}
        onConfirm={() => {
          setOfferNew(false);
          setAddingNew(true);
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        title={t("storeProfile.deleteTitle", { name: unit.name })}
        body={t("storeProfile.deleteBody")}
        confirmLabel={t("common.delete")}
        destructive
        busy={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

/** Keyed by store: after a move nothing read at the old store stays on screen. */
function KeyedUnitPage() {
  return <EquipmentUnitPage key={useSearchParams().get("store")} />;
}

export default function MaintenanceEquipmentPage() {
  return (
    <Suspense fallback={<PizzaLoader fullScreen={false} />}>
      <KeyedUnitPage />
    </Suspense>
  );
}
