"use client";

import { useMemo, useRef, useState } from "react";
import { ChevronDown, Loader2, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EntityCombobox } from "@/components/maintenance-payments/entity-combobox";
import { DiscardChangesDialog } from "@/components/maintenance-technicians/discard-changes-dialog";
import { describedBy, focusFirstInvalid, FormField } from "@/components/maintenance-technicians/form-field";
import { getTicketsFieldErrors } from "@/lib/api/maintenance-tickets-errors";
import { MaintenanceTicketsError } from "@/lib/api/maintenance-error";
import { maintenanceStoreProfileService, useEquipmentTypes } from "@/lib/hooks/use-maintenance-store-profile";
import { useMaintenanceMutation } from "@/lib/hooks/use-maintenance-resource";
import { cn } from "@/lib/utils";
import { PhotoPicker } from "./photo-picker";
import type { EquipmentStatus, EquipmentUnit, EquipmentUnitInput, IdName } from "@/types/maintenance-system";

/** "replaced" is set only by the Mark as replaced action. */
const STATUSES: readonly EquipmentStatus[] = ["active", "out_of_service", "in_storage"];

interface Draft {
  typeId: string;
  name: string;
  manufacturer: string;
  modelNumber: string;
  serialNumber: string;
  locationInStore: string;
  installedOn: string;
  warrantyUntil: string;
  status: EquipmentStatus;
  notes: string;
  /** What it has in its type's extra fields, by field id. */
  values: Record<number, string>;
  /** Fields added here; the type gets them on saving. */
  added: { name: string; value: string }[];
}

function draftOf(unit: EquipmentUnit | null, typeId: number | null, installedOn: string | null): Draft {
  return {
    typeId: unit ? String(unit.type.id) : typeId ? String(typeId) : "",
    name: unit?.name ?? "",
    manufacturer: unit?.manufacturer ?? "",
    modelNumber: unit?.modelNumber ?? "",
    serialNumber: unit?.serialNumber ?? "",
    locationInStore: unit?.locationInStore ?? "",
    installedOn: (unit ? unit.installedOn : installedOn) ?? "",
    warrantyUntil: unit?.warrantyUntil ?? "",
    status: unit?.status.value ?? "active",
    notes: unit?.notes ?? "",
    values: Object.fromEntries((unit?.details ?? []).map((d) => [d.fieldId, d.value ?? ""])),
    added: [],
  };
}

/** Empty → null; anything else goes as typed (serial and model numbers keep every character). */
const orNull = (v: string) => (v.trim() === "" ? null : v);

function toInput(d: Draft, fields: IdName[]): EquipmentUnitInput {
  return {
    equipmentTypeId: Number(d.typeId),
    name: d.name.trim(),
    manufacturer: orNull(d.manufacturer),
    modelNumber: orNull(d.modelNumber),
    serialNumber: orNull(d.serialNumber),
    locationInStore: orNull(d.locationInStore),
    installedOn: orNull(d.installedOn),
    warrantyUntil: orNull(d.warrantyUntil),
    status: d.status,
    notes: orNull(d.notes),
    details: [
      ...fields.map((f) => ({ fieldId: f.id, value: orNull(d.values[f.id] ?? "") })),
      ...d.added.filter((a) => a.name.trim()).map((a) => ({ name: a.name.trim(), value: orNull(a.value) })),
    ],
  };
}

/** Field ids by the API's key, in the order the form shows them. */
const IDS = {
  equipment_type_id: "equipment-type",
  name: "equipment-name",
  manufacturer: "equipment-manufacturer",
  model_number: "equipment-model",
  serial_number: "equipment-serial",
  location_in_store: "equipment-location",
  installed_on: "equipment-installed",
  warranty_until: "equipment-warranty",
  status: "equipment-status",
  notes: "equipment-notes",
} as const;
type FieldKey = keyof typeof IDS;
const FIELD_ORDER = Object.keys(IDS) as FieldKey[];
const DETAIL_FIELDS: readonly FieldKey[] = ["warranty_until", "status", "notes"];

const TEXT_FIELDS = [
  ["manufacturer", "manufacturer", "manufacturer"],
  ["model_number", "modelNumber", "modelNumber"],
  ["serial_number", "serialNumber", "serialNumber"],
  ["location_in_store", "locationInStore", "location"],
] as const;

export function EquipmentFormDialog({
  open,
  store,
  unit,
  typeId = null,
  installedOn = null,
  canAddPhotos = false,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  store: string;
  /** null = add a new one. */
  unit: EquipmentUnit | null;
  /** The type to start a new one with. */
  typeId?: number | null;
  /** The day a replacement took over: without it, it would list the old one's issues too. */
  installedOn?: string | null;
  /** Photos can go with a new one; a saved one has them on its own page. */
  canAddPhotos?: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (unit: EquipmentUnit) => void;
}) {
  const t = useTranslations("maintenanceSystem");
  const { types, isLoading, error: typesError, refresh } = useEquipmentTypes(open);
  const initial = useMemo(() => draftOf(unit, typeId, installedOn), [unit, typeId, installedOn]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // A fresh form every time the dialog opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
  }
  if (open && !wasOpen) {
    setDraft(initial);
    setPhotos([]);
    setErrors({});
    setFormError(null);
    setShowMore(Boolean(initial.warrantyUntil || initial.notes || initial.status !== "active"));
  }

  const save = useMaintenanceMutation(async (input: EquipmentUnitInput) => {
    if (unit) return maintenanceStoreProfileService.updateUnit(store, unit.id, input);
    const created = await maintenanceStoreProfileService.createUnit(store, input);
    if (photos.length) {
      // It is saved by now: a failed upload must not offer to add it twice.
      await maintenanceStoreProfileService.addPhotos(store, created.id, "full_view", photos).catch(() => {
        toast.error(t("storeProfile.photosNotSaved"));
      });
    }
    return created;
  });

  const groups = useMemo(() => {
    const byGroup = new Map<string, { value: string; label: string }[]>();
    for (const type of types) {
      const options = byGroup.get(type.group.name) ?? [];
      options.push({ value: String(type.id), label: type.name });
      byGroup.set(type.group.name, options);
    }
    return [...byGroup.entries()].map(([label, options]) => ({ label, options }));
  }, [types]);

  const type = types.find((x) => String(x.id) === draft.typeId);
  const fields: IdName[] =
    type?.fields ?? (unit && String(unit.type.id) === draft.typeId ? unit.details.map((d) => ({ id: d.fieldId, name: d.name })) : []);

  function setAdded(added: Draft["added"]) {
    setDraft((d) => ({ ...d, added }));
    setErrors((prev) => ({ ...prev, details: "" }));
  }

  function patch<K extends keyof Draft>(key: K, value: Draft[K], field: FieldKey) {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function requestClose() {
    if (save.isPending) return;
    if (photos.length || JSON.stringify(draft) !== JSON.stringify(initial)) setConfirmDiscard(true);
    else onOpenChange(false);
  }

  function focusFirst(found: Record<string, string>) {
    focusFirstInvalid(formRef.current, FIELD_ORDER.map((k) => IDS[k]), Object.fromEntries(FIELD_ORDER.map((k) => [IDS[k], found[k]])));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const required: Record<string, string> = {};
    if (!draft.typeId) required.equipment_type_id = t("storeProfile.typeRequired");
    if (!draft.name.trim()) required.name = t("storeProfile.nameRequired");
    if (draft.added.some((a) => !a.name.trim() && a.value.trim())) required.details = t("storeProfile.fieldNameRequired");
    if (Object.keys(required).length) {
      setErrors(required);
      focusFirst(required);
      return;
    }
    setFormError(null);
    try {
      const saved = await save.run(toInput(draft, fields));
      toast.success(t("common.saved"));
      onOpenChange(false);
      onSaved(saved);
    } catch (err) {
      const fields = getTicketsFieldErrors(err);
      const known = Object.fromEntries(Object.entries(fields).filter(([k]) => k in IDS));
      const unknown = Object.entries(fields).find(([k]) => !(k in IDS));
      setErrors(known);
      setFormError(
        unknown?.[1] ??
          (Object.keys(known).length === 0 && err instanceof MaintenanceTicketsError ? err.message : t("common.saveError")),
      );
      if (Object.keys(known).some((k) => DETAIL_FIELDS.includes(k as FieldKey))) setShowMore(true);
      focusFirst(known);
    }
  }

  const field = (key: FieldKey) => ({
    id: IDS[key],
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": describedBy(IDS[key], errors[key]),
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{unit ? t("storeProfile.editTitle", { name: unit.name }) : t("storeProfile.addEquipment")}</DialogTitle>
            <DialogDescription>{t("storeProfile.formHelp")}</DialogDescription>
          </DialogHeader>

          <form ref={formRef} onSubmit={submit} className="space-y-4" noValidate>
            <FormField
              id={IDS.equipment_type_id}
              label={t("storeProfile.type")}
              required
              help={t("storeProfile.typeHelp")}
              error={errors.equipment_type_id}
            >
              <EntityCombobox
                id={IDS.equipment_type_id}
                groups={groups}
                value={draft.typeId || null}
                onChange={(v) => patch("typeId", v ?? "", "equipment_type_id")}
                placeholder={t("storeProfile.pickType")}
                searchPlaceholder={t("storeProfile.searchType")}
                emptyText={t("payments.noMatches")}
                loading={isLoading}
                invalid={Boolean(errors.equipment_type_id)}
              />
              {typesError && (
                <Button type="button" variant="link" size="sm" className="h-auto p-0 text-destructive" onClick={() => void refresh()}>
                  {typesError.message} · {t("common.retry")}
                </Button>
              )}
            </FormField>

            <FormField id={IDS.name} label={t("common.name")} required help={t("storeProfile.nameHelp")} error={errors.name}>
              <Input {...field("name")} value={draft.name} onChange={(e) => patch("name", e.target.value, "name")} autoComplete="off" />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              {TEXT_FIELDS.map(([apiKey, key, label]) => (
                <FormField key={apiKey} id={IDS[apiKey]} label={t(`storeProfile.${label}`)} error={errors[apiKey]}>
                  <Input {...field(apiKey)} value={draft[key]} onChange={(e) => patch(key, e.target.value, apiKey)} autoComplete="off" />
                </FormField>
              ))}
            </div>

            {!unit && canAddPhotos && (
              <FormField id="equipment-photos" label={t("common.photos")} help={t("storeProfile.photosHelp")}>
                <PhotoPicker id="equipment-photos" files={photos} onChange={setPhotos} />
              </FormField>
            )}

            <FormField id={IDS.installed_on} label={t("storeProfile.installedOn")} help={t("storeProfile.installedHelp")} error={errors.installed_on}>
              <Input {...field("installed_on")} type="date" value={draft.installedOn} onChange={(e) => patch("installedOn", e.target.value, "installed_on")} />
            </FormField>

            {fields.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2">
                {fields.map((f) => (
                  <FormField key={f.id} id={`equipment-field-${f.id}`} label={f.name}>
                    <Input
                      id={`equipment-field-${f.id}`}
                      value={draft.values[f.id] ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, values: { ...d.values, [f.id]: e.target.value } }))}
                      autoComplete="off"
                    />
                  </FormField>
                ))}
              </div>
            )}

            {type && (
              <div className="space-y-2">
                {draft.added.map((row, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      value={row.name}
                      onChange={(e) => setAdded(draft.added.map((a, at) => (at === i ? { ...a, name: e.target.value } : a)))}
                      aria-label={t("storeProfile.fieldName")}
                      placeholder={t("storeProfile.fieldNameExample")}
                      autoComplete="off"
                      autoFocus
                    />
                    <Input
                      value={row.value}
                      onChange={(e) => setAdded(draft.added.map((a, at) => (at === i ? { ...a, value: e.target.value } : a)))}
                      aria-label={t("storeProfile.fieldValue")}
                      placeholder={t("storeProfile.fieldValueExample")}
                      autoComplete="off"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="shrink-0"
                      onClick={() => setAdded(draft.added.filter((_, at) => at !== i))}
                      aria-label={t("storeProfile.removeField", { name: row.name })}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
                {errors.details && <p role="alert" className="text-xs font-medium text-destructive">{errors.details}</p>}
                <Button type="button" variant="outline" size="sm" onClick={() => setAdded([...draft.added, { name: "", value: "" }])}>
                  <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                  {t("storeProfile.addField")}
                </Button>
                {draft.added.length > 0 && (
                  <p className="text-xs text-muted-foreground">{t("storeProfile.addFieldHelp", { type: type.name })}</p>
                )}
              </div>
            )}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ms-2 text-muted-foreground"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
            >
              <ChevronDown className={cn("me-1 h-4 w-4 transition-transform", showMore && "rotate-180")} aria-hidden="true" />
              {showMore ? t("common.fewerDetails") : t("common.moreDetails")}
            </Button>

            {showMore && (
              <div className="space-y-4">
                <FormField id={IDS.warranty_until} label={t("storeProfile.warrantyUntil")} error={errors.warranty_until}>
                  <Input {...field("warranty_until")} type="date" value={draft.warrantyUntil} onChange={(e) => patch("warrantyUntil", e.target.value, "warranty_until")} />
                </FormField>
                {draft.status !== "replaced" && (
                  <FormField id={IDS.status} label={t("common.status")} error={errors.status}>
                    <Select value={draft.status} onValueChange={(v) => patch("status", v as EquipmentStatus, "status")}>
                      <SelectTrigger {...field("status")} className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent position="popper">
                        {STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`storeProfile.status.${s}`)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FormField>
                )}
                <FormField id={IDS.notes} label={t("common.notes")} error={errors.notes}>
                  <Textarea {...field("notes")} rows={3} value={draft.notes} onChange={(e) => patch("notes", e.target.value, "notes")} />
                </FormField>
              </div>
            )}

            {formError && (
              <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={requestClose} disabled={save.isPending}>{t("common.cancel")}</Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {save.isPending ? t("common.saving") : unit ? t("common.save") : t("storeProfile.addEquipment")}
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
          onOpenChange(false);
        }}
      />
    </>
  );
}
