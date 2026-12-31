"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Camera, ChevronDown, ChevronUp, ImagePlus, Loader2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FieldError } from "@/components/maintenance-tickets/form-bits";
import { getTicketsFieldErrors, isCancelled } from "@/lib/api/maintenance-tickets-errors";
import { maintenanceCatalogService } from "@/lib/api/services/maintenance-catalog.service";
import { usePartCategories } from "@/lib/hooks/use-maintenance-catalog";
import { useStorageWrites } from "@/lib/hooks/use-storage";
import { findNameClash, tidyName } from "@/lib/maintenance/names";
import { PART_UNITS, vocabOptions, vocabText } from "@/lib/maintenance/vocabulary";
import { useDiscardGuard, useResetOnOpen } from "./discard-guard";
import { SpotPicker } from "./spot-picker";
import type { Part, PartCondition, PartInput, PartMeasureUnit } from "@/types/maintenance-system";
import type { StorageLocation } from "@/types/storage.types";

/**
 * Add a part to the catalog, or edit one (catalog `POST parts` /
 * `PATCH parts/{part}`). The name is checked against the catalog while it is
 * typed — the same rule as the server (case and repeated spaces ignored) —
 * so "There is already a part called X" shows before Save, not after.
 *
 * Adding can also say what is on the shelf now (counted in as opening stock).
 * Photos are uploaded after the part is saved, so a failed upload keeps it.
 */

const NONE = "__none__";
const CONDITIONS: readonly PartCondition[] = ["new", "used"];

interface FormState {
  name: string;
  nameAr: string;
  code: string;
  categoryId: number | null;
  condition: PartCondition | null;
  /** "On the shelf now" (adding only). */
  locationId: number | null;
  quantity: string;
  placeValueIds: number[];
  unit: PartMeasureUnit;
  trackSerials: boolean;
  brand: string;
  model: string;
  partNumber: string;
  description: string;
}

function stateOf(part: Part | null | undefined): FormState {
  return {
    name: part?.name ?? "",
    nameAr: part?.nameAr ?? "",
    code: part?.code ?? "",
    categoryId: part?.category?.id ?? null,
    condition: part?.condition ?? null,
    locationId: null,
    quantity: "",
    placeValueIds: [],
    unit: part?.unit ?? "each",
    trackSerials: part?.trackSerials ?? false,
    brand: part?.brand ?? "",
    model: part?.model ?? "",
    partNumber: part?.partNumber ?? "",
    description: part?.description ?? "",
  };
}

const orNull = (value: string) => value.trim() || null;

/** The API's 422 key for each field. */
const ERROR_KEY: Record<keyof FormState, string> = {
  name: "name",
  nameAr: "name_ar",
  code: "code",
  categoryId: "part_category_id",
  condition: "condition",
  locationId: "opening.storage_location_id",
  quantity: "opening.quantity",
  placeValueIds: "opening.place_value_ids",
  unit: "unit",
  trackSerials: "track_serials",
  brand: "brand",
  model: "model",
  partNumber: "part_number",
  description: "description",
};

export interface PartFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Set to edit; omit to add. */
  part?: Part | null;
  /** The catalog, for the live duplicate-name check. */
  catalog: readonly Part[];
  onSaved: (part: Part) => void;
  /** May upload photos (POST parts/{part}/attachments). */
  canAddPhotos: boolean;
  /** Where "On the shelf now" can be; only adding asks. */
  locations?: readonly StorageLocation[];
  canDeclareSpots?: boolean;
  /** Opens the Locations tab on a location, to lay out its spots. */
  onSetUpSpots?: (locationId: number) => void;
}

export function PartFormDialog({
  open,
  onOpenChange,
  part,
  catalog,
  onSaved,
  canAddPhotos,
  locations = [],
  canDeclareSpots,
  onSetUpSpots,
}: PartFormDialogProps) {
  const t = useTranslations("maintenanceSystem");
  const { createPart, updatePart } = useStorageWrites();
  const [form, setForm] = useState<FormState>(() => stateOf(part));
  const [initial, setInitial] = useState<FormState>(() => stateOf(part));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [moreOpen, setMoreOpen] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const { categories } = usePartCategories(open);
  const nameRef = useRef<HTMLInputElement>(null);
  const isEdit = Boolean(part);
  const saving = createPart.isPending || updatePart.isPending || uploading;

  useResetOnOpen(open, () => {
    const next = stateOf(part);
    setForm(next);
    setInitial(next);
    setErrors({});
    setMoreOpen(Boolean(part?.description));
    setPhotos([]);
  });

  const dirty = useMemo(() => photos.length > 0 || JSON.stringify(form) !== JSON.stringify(initial), [form, initial, photos]);
  const guard = useDiscardGuard(dirty && !saving, () => onOpenChange(false));
  const clash = findNameClash(form.name, catalog, part?.id);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[ERROR_KEY[key]];
      return next;
    });
  }

  async function submit() {
    const name = tidyName(form.name);
    if (!name || clash) {
      setErrors({
        name: name ? t("names.duplicatePart", { name: clash?.name ?? name }) : t("storage.parts.nameRequired"),
      });
      nameRef.current?.focus();
      return;
    }
    // A serial-tracked part names its pieces on a movement instead.
    const onShelf = !isEdit && !form.trackSerials && (form.locationId != null || form.quantity.trim() !== "");
    const quantity = Number(form.quantity);
    if (onShelf && (form.locationId == null || !(quantity > 0))) {
      const problems: Record<string, string> = {};
      if (form.locationId == null) problems[ERROR_KEY.locationId] = t("storage.record.problems.required");
      if (!(quantity > 0)) problems[ERROR_KEY.quantity] = t("storage.record.problems.positive");
      setErrors(problems);
      return;
    }
    const input: PartInput = {
      name,
      nameAr: orNull(form.nameAr),
      // Left out on create, the server gives the next number.
      code: form.code.trim() || (isEdit ? null : undefined),
      partCategoryId: form.categoryId,
      condition: form.condition,
      opening:
        onShelf && form.locationId != null
          ? { storageLocationId: form.locationId, quantity, placeValueIds: form.placeValueIds }
          : undefined,
      unit: form.unit,
      trackSerials: form.trackSerials,
      brand: orNull(form.brand),
      model: orNull(form.model),
      partNumber: orNull(form.partNumber),
      description: orNull(form.description),
    };
    try {
      let saved = part ? await updatePart.run(part.id, input) : await createPart.run(input);
      let photosFailed = false;
      if (photos.length) {
        setUploading(true);
        try {
          const added = await maintenanceCatalogService.addPartAttachments(saved.id, photos);
          saved = { ...saved, attachments: [...(saved.attachments ?? []), ...added] };
        } catch {
          photosFailed = true;
        } finally {
          setUploading(false);
        }
      }
      if (photosFailed) toast.warning(t("storage.parts.photosFailed", { name: saved.name }));
      else toast.success(isEdit ? t("storage.parts.updated", { name: saved.name }) : t("storage.parts.created", { name: saved.name }));
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      if (isCancelled(err)) return;
      const fields = getTicketsFieldErrors(err);
      if (Object.keys(fields).length) {
        setErrors(fields);
        if (fields.name) nameRef.current?.focus();
        if (fields.description) setMoreOpen(true);
      } else {
        toast.error(err instanceof Error ? err.message : t("common.saveError"));
      }
    }
  }

  const nameError = errors.name ?? (clash ? t("names.duplicatePart", { name: clash.name }) : undefined);
  let submitLabel = isEdit ? t("common.save") : t("storage.parts.addPart");
  if (saving) submitLabel = t("common.saving");

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : guard.requestClose())}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading font-semibold">
              {isEdit ? t("storage.parts.editTitle") : t("storage.parts.addTitle")}
            </DialogTitle>
            <DialogDescription>{t("storage.parts.formHelp")}</DialogDescription>
          </DialogHeader>

          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {canAddPhotos && <PhotoPicks files={photos} onChange={setPhotos} disabled={saving} />}

            <div className="space-y-1.5">
              <Label htmlFor="part-name">
                {t("common.name")} <span className="text-destructive">*</span>
              </Label>
              <Input
                id="part-name"
                ref={nameRef}
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                aria-invalid={Boolean(nameError)}
                aria-describedby="part-name-error"
                autoFocus
              />
              {nameError && (
                <p id="part-name-error" className="flex items-center gap-1 text-[11px] text-destructive">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {nameError}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="part-name-ar">{t("storage.parts.nameAr")}</Label>
              <Input id="part-name-ar" dir="rtl" lang="ar" value={form.nameAr} onChange={(e) => set("nameAr", e.target.value)} />
              <FieldError message={errors.name_ar} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="part-category">{t("common.category")}</Label>
                <Select
                  value={form.categoryId != null ? String(form.categoryId) : NONE}
                  onValueChange={(v) => set("categoryId", v === NONE ? null : Number(v))}
                >
                  <SelectTrigger id="part-category" className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t("storage.stock.noCategory")}</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError message={errors.part_category_id} />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("storage.parts.condition")}</p>
                <div className="flex gap-2" role="group" aria-label={t("storage.parts.condition")}>
                  {CONDITIONS.map((c) => (
                    <Button
                      key={c}
                      type="button"
                      size="sm"
                      variant={form.condition === c ? "default" : "outline"}
                      className="h-9 flex-1"
                      aria-pressed={form.condition === c}
                      // Pressing the chosen one again leaves it unsaid.
                      onClick={() => set("condition", form.condition === c ? null : c)}
                    >
                      {t(`storage.parts.conditions.${c}`)}
                    </Button>
                  ))}
                </div>
                <FieldError message={errors.condition} />
              </div>
            </div>

            {!isEdit && !form.trackSerials && (
              <fieldset className="space-y-2 rounded-md border p-3">
                <legend className="px-1 text-sm font-medium">{t("storage.parts.shelf")}</legend>
                <p className="text-[11px] text-muted-foreground">{t("storage.parts.shelfHelp")}</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="part-location">{t("storage.movements.location")}</Label>
                    <Select
                      value={form.locationId != null ? String(form.locationId) : ""}
                      onValueChange={(v) => {
                        set("locationId", Number(v));
                        set("placeValueIds", []);
                      }}
                    >
                      <SelectTrigger id="part-location" className="h-9">
                        <SelectValue placeholder={t("storage.record.pickLocation")} />
                      </SelectTrigger>
                      <SelectContent>
                        {locations.map((l) => (
                          <SelectItem key={l.id} value={String(l.id)}>
                            {l.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError message={errors["opening.storage_location_id"]} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="part-quantity">{t("storage.record.quantity")}</Label>
                    <Input
                      id="part-quantity"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      className="h-9 tabular-nums"
                      value={form.quantity}
                      onChange={(e) => set("quantity", e.target.value)}
                    />
                    <FieldError message={errors["opening.quantity"]} />
                  </div>
                </div>
                <SpotPicker
                  locationId={form.locationId}
                  locationName={locations.find((l) => l.id === form.locationId)?.name}
                  value={form.placeValueIds}
                  onChange={(ids) => set("placeValueIds", ids)}
                  canDeclare={canDeclareSpots}
                  disabled={saving}
                  onSetUp={onSetUpSpots ? (id) => guard.requestClose(() => onSetUpSpots(id)) : undefined}
                />
                <FieldError message={errors["opening.place_value_ids"]} />
              </fieldset>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="part-code">{t("storage.parts.code")}</Label>
                <Input id="part-code" value={form.code} onChange={(e) => set("code", e.target.value)} className="tabular-nums" />
                {!isEdit && <p className="text-[11px] text-muted-foreground">{t("storage.parts.codeHelp")}</p>}
                <FieldError message={errors.code} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="part-unit">{t("storage.parts.unit")}</Label>
                <Select value={form.unit} onValueChange={(v) => set("unit", v as PartMeasureUnit)}>
                  <SelectTrigger id="part-unit" className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {vocabOptions(PART_UNITS).map((u) => (
                      <SelectItem key={u.value} value={u.value}>
                        {vocabText(t, u)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">{t("storage.parts.unitHelp")}</p>
                <FieldError message={errors.unit} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="part-number">{t("storage.parts.partNumber")}</Label>
                <Input id="part-number" value={form.partNumber} onChange={(e) => set("partNumber", e.target.value)} />
                <FieldError message={errors.part_number} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="part-brand">{t("storage.parts.brand")}</Label>
                <Input id="part-brand" value={form.brand} onChange={(e) => set("brand", e.target.value)} />
                <FieldError message={errors.brand} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="part-model">{t("storage.parts.model")}</Label>
                <Input id="part-model" value={form.model} onChange={(e) => set("model", e.target.value)} />
                <FieldError message={errors.model} />
              </div>
            </div>

            <div className="flex items-start justify-between gap-3 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="part-serials">{t("storage.parts.trackSerials")}</Label>
                <p className="text-[11px] text-muted-foreground">{t("storage.parts.trackSerialsHelp")}</p>
                <FieldError message={errors.track_serials} />
              </div>
              <Switch id="part-serials" checked={form.trackSerials} onCheckedChange={(v) => set("trackSerials", v)} />
            </div>

            <div>
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setMoreOpen((v) => !v)}>
                {moreOpen ? <ChevronUp className="me-1 h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="me-1 h-3.5 w-3.5" aria-hidden="true" />}
                {moreOpen ? t("common.fewerDetails") : t("common.moreDetails")}
              </Button>
              {moreOpen && (
                <div className="mt-2 space-y-1.5">
                  <Label htmlFor="part-description">
                    {t("common.description")} <span className="text-xs text-muted-foreground">({t("common.optional")})</span>
                  </Label>
                  <Textarea
                    id="part-description"
                    rows={3}
                    value={form.description}
                    onChange={(e) => set("description", e.target.value)}
                  />
                  <FieldError message={errors.description} />
                </div>
              )}
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={guard.requestClose} disabled={saving}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={saving || Boolean(clash)}>
                {saving && <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                {submitLabel}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {guard.dialog}
    </>
  );
}

/** Photos to upload: taken with the phone's camera, or picked from files. */
function PhotoPicks({ files, onChange, disabled }: { files: File[]; onChange: (files: File[]) => void; disabled: boolean }) {
  const t = useTranslations("maintenanceSystem");
  const cameraRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const pick = (input: HTMLInputElement) => {
    onChange([...files, ...Array.from(input.files ?? [])]);
    // Let the same photo be picked again after removing it.
    input.value = "";
  };

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{t("common.photos")}</p>
      <div className="flex flex-wrap items-center gap-2">
        {files.map((file, i) => (
          <PickedPhoto
            key={`${file.name}-${file.lastModified}-${i}`}
            file={file}
            disabled={disabled}
            onRemove={() => onChange(files.filter((_, index) => index !== i))}
          />
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => cameraRef.current?.click()} disabled={disabled}>
          <Camera className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {t("storage.parts.takePhoto")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => filesRef.current?.click()} disabled={disabled}>
          <ImagePlus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {t("storage.parts.choosePhotos")}
        </Button>
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pick(e.currentTarget)} />
      <input ref={filesRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => pick(e.currentTarget)} />
    </div>
  );
}

function PickedPhoto({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled: boolean }) {
  const t = useTranslations("maintenanceSystem");
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <span className="relative inline-flex">
      {/* eslint-disable-next-line @next/next/no-img-element -- a local file not uploaded yet */}
      <img ref={ref} alt={file.name} className="h-14 w-14 rounded-md border object-cover" />
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        className="absolute -end-1.5 -top-1.5 rounded-full border bg-background p-0.5 text-muted-foreground hover:text-destructive"
        aria-label={t("storage.parts.removePhoto", { name: file.name })}
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </span>
  );
}
