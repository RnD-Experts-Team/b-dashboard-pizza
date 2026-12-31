"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/maintenance-tickets/form-bits";
import { getTicketsFieldErrors, isCancelled } from "@/lib/api/maintenance-tickets-errors";
import { maintenanceCatalogService } from "@/lib/api/services/maintenance-catalog.service";
import { formatQuantity } from "@/lib/maintenance/money";
import type { CategoryFilter } from "@/lib/storage/storage-url";
import { cn } from "@/lib/utils";
import { useDiscardGuard, useResetOnOpen } from "./discard-guard";
import { StorageEmptyState, StorageErrorState, StorageSkeleton, TBL, TD, TH } from "./storage-shared";
import type { PartCategory, PartCategoryStock } from "@/types/maintenance-system";

const PERCENT = 100;

/**
 * Categories: what the storage holds by what the parts are used for. Most
 * pieces first, "No category" last; a row opens the Stock list filtered to it.
 */

export interface CategoriesTabProps {
  categories: PartCategoryStock["categories"];
  uncategorized: PartCategoryStock["uncategorized"] | null;
  isLoading: boolean;
  error: { message: string } | null;
  onRetry: () => void;
  onOpen: (category: CategoryFilter) => void;
  canAdd: boolean;
  canRename: boolean;
  canDelete: boolean;
  onChanged: () => void;
}

export function CategoriesTab({
  categories,
  uncategorized,
  isLoading,
  error,
  onRetry,
  onOpen,
  canAdd,
  canRename,
  canDelete,
  onChanged,
}: CategoriesTabProps) {
  const t = useTranslations("maintenanceSystem");
  /** The dialog's subject: "new", the category being renamed, or closed. */
  const [editing, setEditing] = useState<PartCategory | "new" | null>(null);
  const [deleting, setDeleting] = useState<PartCategory | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove(category: PartCategory) {
    setBusy(true);
    try {
      await maintenanceCatalogService.deletePartCategory(category.id);
      toast.success(t("storage.categories.deleted", { name: category.name }));
      setDeleting(null);
      onChanged();
    } catch (err) {
      if (!isCancelled(err)) {
        toast.error(getTicketsFieldErrors(err).part_category ?? (err instanceof Error ? err.message : t("common.saveError")));
      }
    } finally {
      setBusy(false);
    }
  }

  if (error && categories.length === 0) return <StorageErrorState message={error.message} onRetry={onRetry} />;
  if (isLoading && categories.length === 0) return <StorageSkeleton rows={4} />;

  const rows = [...categories].sort((a, b) => Number(b.onHand) - Number(a.onHand));
  const loose = uncategorized && (uncategorized.partsCount > 0 || Number(uncategorized.onHand) !== 0) ? uncategorized : null;
  const largest = Math.max(0, ...rows.map((c) => Number(c.onHand)), Number(loose?.onHand ?? 0));

  const addButton = canAdd ? (
    <Button variant="outline" size="sm" className="h-9" onClick={() => setEditing("new")}>
      <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
      {t("storage.categories.add")}
    </Button>
  ) : null;

  return (
    <div className="space-y-3">
      {rows.length === 0 && !loose ? (
        <StorageEmptyState icon={Tag} description={t("storage.categories.empty")} action={addButton} />
      ) : (
        <>
          {addButton && <div className="flex justify-end">{addButton}</div>}
          <div className="overflow-x-auto rounded-md border bg-card">
            <table className={TBL}>
              <thead>
                <tr>
                  <th className={TH}>{t("common.category")}</th>
                  <th className={cn(TH, "text-end")}>{t("storage.categories.parts")}</th>
                  <th className={cn(TH, "w-2/5 text-end")}>{t("storage.categories.onHand")}</th>
                  {(canRename || canDelete) && <th className={TH} />}
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <CategoryRow key={c.id} name={c.name} nameAr={c.nameAr} count={c} largest={largest} onOpen={() => onOpen(c.id)}>
                    {(canRename || canDelete) && (
                      <td className={cn(TD, "w-px whitespace-nowrap")} onClick={(e) => e.stopPropagation()}>
                        {canRename && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={() => setEditing(c)}
                            aria-label={t("storage.categories.rename", { name: c.name })}
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={() => setDeleting(c)}
                            aria-label={t("storage.categories.remove", { name: c.name })}
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </Button>
                        )}
                      </td>
                    )}
                  </CategoryRow>
                ))}
                {loose && (
                  <CategoryRow name={t("storage.stock.noCategory")} count={loose} largest={largest} onOpen={() => onOpen("none")}>
                    {(canRename || canDelete) && <td className={TD} />}
                  </CategoryRow>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      <CategoryDialog
        open={editing != null}
        category={editing === "new" ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={onChanged}
      />

      <AlertDialog open={deleting != null} onOpenChange={(o) => !o && !busy && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-heading font-semibold">
              {t("storage.categories.deleteTitle", { name: deleting?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("storage.categories.deleteBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) void remove(deleting);
              }}
            >
              {busy && <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** One category: its parts, and its pieces with a bar scaled to the largest. */
function CategoryRow({
  name,
  nameAr,
  count,
  largest,
  onOpen,
  children,
}: {
  name: string;
  nameAr?: string | null;
  count: { partsCount: number; onHand: string };
  largest: number;
  onOpen: () => void;
  children: React.ReactNode;
}) {
  const share = largest > 0 ? Math.max(0, Number(count.onHand)) / largest : 0;
  return (
    <tr className="cursor-pointer hover:bg-muted/40" onClick={onOpen}>
      <td className={TD}>
        {/* The row's click, for the keyboard: it bubbles up. */}
        <button type="button" className="text-start font-medium hover:underline focus-visible:underline">
          {name}
        </button>
        {nameAr && (
          <span className="ms-2 text-muted-foreground">
            <span dir="rtl" lang="ar">
              {nameAr}
            </span>
          </span>
        )}
      </td>
      <td className={cn(TD, "text-end tabular-nums")}>{count.partsCount}</td>
      <td className={TD}>
        <div className="flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full rounded-full bg-primary/70" style={{ width: `${share * PERCENT}%` }} />
          </div>
          <span className="w-12 shrink-0 text-end font-semibold tabular-nums">{formatQuantity(count.onHand)}</span>
        </div>
      </td>
      {children}
    </tr>
  );
}

/** Add a category, or rename one. */
function CategoryDialog({
  open,
  category,
  onClose,
  onSaved,
}: {
  open: boolean;
  category: PartCategory | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("maintenanceSystem");
  const [name, setName] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const dirty = name !== (category?.name ?? "") || nameAr !== (category?.nameAr ?? "");
  const guard = useDiscardGuard(open && dirty && !saving, onClose);

  useResetOnOpen(open, () => {
    setName(category?.name ?? "");
    setNameAr(category?.nameAr ?? "");
    setErrors({});
  });

  async function submit() {
    if (!name.trim()) {
      setErrors({ name: t("storage.categories.nameRequired") });
      return;
    }
    setSaving(true);
    try {
      const input = { name: name.trim(), nameAr: nameAr.trim() || null };
      const saved = category
        ? await maintenanceCatalogService.updatePartCategory(category.id, input)
        : await maintenanceCatalogService.createPartCategory(input);
      toast.success(t(category ? "storage.categories.updated" : "storage.categories.created", { name: saved.name }));
      onSaved();
      onClose();
    } catch (err) {
      if (isCancelled(err)) return;
      const fields = getTicketsFieldErrors(err);
      if (Object.keys(fields).length) setErrors(fields);
      else toast.error(err instanceof Error ? err.message : t("common.saveError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && guard.requestClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading font-semibold">
              {category ? t("storage.categories.renameTitle") : t("storage.categories.add")}
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="category-name">
                {t("common.name")} <span className="text-destructive">*</span>
              </Label>
              <Input id="category-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(errors.name)} autoFocus />
              <FieldError message={errors.name} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category-name-ar">{t("storage.parts.nameAr")}</Label>
              <Input id="category-name-ar" dir="rtl" lang="ar" value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
              <FieldError message={errors.name_ar} />
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={guard.requestClose} disabled={saving}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                {t("common.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {guard.dialog}
    </>
  );
}
