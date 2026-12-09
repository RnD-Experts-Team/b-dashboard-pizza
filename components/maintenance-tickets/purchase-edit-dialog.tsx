"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/lib/auth/auth.store";
import { cn } from "@/lib/utils";
import { maintenancePaymentsService } from "@/lib/api/services/maintenance-payments.service";
import type { TechnicianPurchase } from "@/types/maintenance-system";
import { ActionDialog, Field, useDialogSubmit } from "./ticket/dialog-kit";
import { amountOrNull } from "./ticket/format";
import { AmountInput } from "./ticket/dialogs/inspection-approval-dialogs";

/**
 * Editing a technician purchase (MAINTENANCE §7), from the ticket's Costs tab
 * and the trip drawer: the old one is kept, marked mistaken; the new one says
 * who edited it. Its receipts move with it. A purchase already paid back is
 * edited on its payment, so it gets no button. MOS only (the global route).
 */
export function PurchaseEditButton({
  purchase,
  onSaved,
  className,
}: {
  purchase: TechnicianPurchase;
  onSaved: () => void;
  className?: string;
}) {
  const t = useTranslations("maintenanceSystem.tickets.edit");
  const canAccessRoute = useAuthStore((s) => s.canAccessRoute);
  const [open, setOpen] = useState(false);
  const allowed = canAccessRoute({ service: "Maintenance", method: "POST", path: "/technician-purchases/*/edit" });
  if (!allowed || purchase.mistaken || purchase.paid) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
          className,
        )}
        aria-label={t("titles.purchase")}
      >
        <Pencil className="h-3 w-3" aria-hidden="true" />
        {t("button")}
      </button>
      {open ? <PurchaseEditDialog purchase={purchase} onClose={() => setOpen(false)} onSaved={onSaved} /> : null}
    </>
  );
}

function PurchaseEditDialog({ purchase, onClose, onSaved }: { purchase: TechnicianPurchase; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("maintenanceSystem");
  const form = useDialogSubmit();
  const start = {
    description: purchase.description,
    quantity: purchase.quantity == null ? "" : String(purchase.quantity),
    total: String(purchase.totalCost ?? ""),
    supplier: purchase.supplier?.name ?? "",
    serial: purchase.serialNumber ?? "",
  };
  const [description, setDescription] = useState(start.description);
  const [quantity, setQuantity] = useState(start.quantity);
  const [total, setTotal] = useState(start.total);
  const [supplier, setSupplier] = useState(start.supplier);
  const [serial, setSerial] = useState(start.serial);
  const dirty =
    description !== start.description || quantity !== start.quantity || total !== start.total || supplier !== start.supplier || serial !== start.serial;

  async function onSubmit() {
    const missing: Record<string, string> = {};
    const cost = amountOrNull(total);
    if (!description.trim()) missing.description = t("tickets.edit.descriptionRequired");
    if (cost == null) missing.total_cost = t("tickets.dialogs.amountRequired");
    if (Object.keys(missing).length) return form.setFieldErrors(missing);
    const sameSupplier = purchase.supplier != null && supplier.trim() === purchase.supplier.name;
    const ok = await form.submit(
      () =>
        maintenancePaymentsService.editTechnicianPurchase(purchase.id, {
          description: description.trim(),
          quantity: quantity.trim() ? Number(quantity) : null,
          totalCost: cost as string,
          partId: purchase.part?.id ?? null,
          ticketIssueId: purchase.ticketIssue?.id ?? null,
          serialNumber: serial.trim() || null,
          ...(sameSupplier ? { supplierId: purchase.supplier?.id ?? null } : { supplierName: supplier.trim() || null }),
        }),
      t("tickets.edit.saved"),
    );
    if (ok) {
      onSaved();
      onClose();
    }
  }

  return (
    <ActionDialog
      open
      onOpenChange={(next) => !next && onClose()}
      form={form}
      dirty={dirty}
      title={t("tickets.edit.titles.purchase")}
      description={t("tickets.edit.purchaseHelp")}
      submitLabel={t("tickets.edit.save")}
      canSubmit={dirty}
      onSubmit={() => void onSubmit()}
    >
      <Field id="edit-purchase-what" label={t("tickets.edit.description")} required error={form.fieldError("description")}>
        <Input id="edit-purchase-what" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={255} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="edit-purchase-cost" label={t("tickets.edit.totalCost")} required error={form.fieldError("total_cost")}>
          <AmountInput id="edit-purchase-cost" value={total} onChange={setTotal} invalid={Boolean(form.fieldError("total_cost"))} />
        </Field>
        <Field id="edit-purchase-qty" label={t("tickets.edit.quantity")} help={t("common.optional")} error={form.fieldError("quantity")}>
          <Input id="edit-purchase-qty" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="edit-purchase-supplier" label={t("tickets.edit.supplier")} help={t("common.optional")} error={form.fieldError("supplier_name")}>
          <Input id="edit-purchase-supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} maxLength={255} />
        </Field>
        <Field id="edit-purchase-serial" label={t("tickets.edit.serial")} help={t("common.optional")} error={form.fieldError("serial_number")}>
          <Input id="edit-purchase-serial" value={serial} onChange={(e) => setSerial(e.target.value)} maxLength={255} />
        </Field>
      </div>
    </ActionDialog>
  );
}
