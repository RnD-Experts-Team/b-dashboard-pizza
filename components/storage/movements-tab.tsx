"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, History, Loader2, MoreHorizontal, Pencil, Undo2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TechnicianSelect } from "@/components/maintenance-technicians/technician-select";
import { SearchableSelect } from "@/components/shared/searchable-select";
import { isCancelled } from "@/lib/api/maintenance-tickets-errors";
import { useStockMovements, useStorageWrites } from "@/lib/hooks/use-storage";
import { formatMoney, formatQuantity } from "@/lib/maintenance/money";
import { MOVEMENT_TYPES, vocabOptions } from "@/lib/maintenance/vocabulary";
import { canEditMovement, canMarkMovementMistaken, movementPeople, partOption, summarizeMovement } from "@/lib/storage/stock-forms";
import { hasMovementFilters, toMovementApiFilters, type MovementUrlFilters } from "@/lib/storage/storage-url";
import { formatWireDateTime } from "@/lib/utils/date-display";
import {
  MovementTypeLabel,
  PaginationBar,
  StorageEmptyState,
  StorageErrorState,
  StorageSkeleton,
  TBL,
  TD,
  TH,
} from "./storage-shared";
import { StockActionDialog, type HeldLocation } from "./stock-action-dialog";
import type { Part } from "@/types/maintenance-system";
import type { PostableStockMovementType, StockMovement, StorageLocation } from "@/types/storage.types";

/**
 * Movements: the append-only ledger in plain words (Bought · Used · Returned ·
 * Moved · Opening stock · Stock count · Damaged or lost · Undone). A mistake is
 * never deleted: "Mark as mistake" writes an Undone movement that puts the
 * stock back, and the original stays here, struck through. "Edit" does the
 * same and records the corrected version in its place, which says who
 * edited it; the old one says it was replaced.
 */

const ALL = "__all__";

export interface MovementsTabProps {
  filters: MovementUrlFilters;
  onFiltersChange: (patch: Record<string, string | number | null>) => void;
  parts: readonly Part[];
  locations: readonly StorageLocation[];
  heldLocations: readonly HeldLocation[];
  canMarkMistaken: boolean;
  /** POST stock-movements/{id}/edit is allowed. */
  canEdit: boolean;
  /** GET technicians is allowed: the history can be narrowed to one of them. */
  canFilterByTechnician: boolean;
  revision: number;
  onChanged: () => void;
}

export function MovementsTab({ filters, onFiltersChange, parts, locations, heldLocations, canMarkMistaken, canEdit, canFilterByTechnician, revision, onChanged }: MovementsTabProps) {
  const t = useTranslations("maintenanceSystem");
  const apiFilters = useMemo(() => toMovementApiFilters(filters), [filters]);
  const { rows, meta, isLoading, isRefreshing, error, refresh } = useStockMovements(apiFilters, true, revision);
  const [confirming, setConfirming] = useState<StockMovement | null>(null);
  const [editing, setEditing] = useState<StockMovement | null>(null);
  const actions = (m: StockMovement) => ({
    canMarkMistaken,
    canEdit,
    onMarkMistaken: () => setConfirming(m),
    onEdit: () => setEditing(m),
  });
  const filtered = hasMovementFilters(filters);

  const partOptions = useMemo(
    () => [{ value: 0, label: t("storage.movements.allParts") }, ...parts.map(partOption)],
    [parts, t],
  );

  const clear = () => onFiltersChange({ type: null, part: null, loc: null, who: null, from: null, to: null, page: null });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-full space-y-1 sm:w-44">
          <Label className="text-xs text-muted-foreground">{t("storage.movements.type")}</Label>
          <Select value={filters.type ?? ALL} onValueChange={(v) => onFiltersChange({ type: v === ALL ? null : v, page: null })}>
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("storage.movements.allTypes")}</SelectItem>
              {vocabOptions(MOVEMENT_TYPES).map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  <MovementTypeLabel type={entry.value} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full space-y-1 sm:w-56">
          <Label className="text-xs text-muted-foreground">{t("storage.stock.part")}</Label>
          <SearchableSelect
            options={partOptions}
            value={filters.partId ?? 0}
            onChange={(id) => onFiltersChange({ part: id || null, page: null })}
            searchPlaceholder={t("storage.record.partSearch")}
            emptyText={t("storage.record.noParts")}
          />
        </div>
        <div className="w-full space-y-1 sm:w-44">
          <Label className="text-xs text-muted-foreground">{t("storage.movements.location")}</Label>
          <Select value={filters.locationId ? String(filters.locationId) : ALL} onValueChange={(v) => onFiltersChange({ loc: v === ALL ? null : Number(v), page: null })}>
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("storage.stock.allLocations")}</SelectItem>
              {locations.map((l) => (
                <SelectItem key={l.id} value={String(l.id)}>
                  {l.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {canFilterByTechnician && (
          <div className="w-full space-y-1 sm:w-48">
            <Label htmlFor="mv-who" className="text-xs text-muted-foreground">
              {t("storage.record.whoDidIt")}
            </Label>
            <TechnicianSelect
              id="mv-who"
              value={filters.technicianId ?? null}
              onChange={(id) => onFiltersChange({ who: id, page: null })}
              placeholder={t("storage.movements.anyTechnician")}
            />
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor="mv-from" className="text-xs text-muted-foreground">
            {t("storage.movements.from")}
          </Label>
          <Input id="mv-from" type="date" className="h-9 w-40" value={filters.from ?? ""} onChange={(e) => onFiltersChange({ from: e.target.value || null, page: null })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="mv-to" className="text-xs text-muted-foreground">
            {t("storage.movements.to")}
          </Label>
          <Input id="mv-to" type="date" className="h-9 w-40" value={filters.to ?? ""} onChange={(e) => onFiltersChange({ to: e.target.value || null, page: null })} />
        </div>
        {filtered && (
          <Button variant="ghost" size="sm" className="h-9" onClick={clear}>
            {t("common.clearAll")}
          </Button>
        )}
      </div>

      {error && rows.length === 0 && <StorageErrorState message={error.message} onRetry={() => void refresh()} />}
      {!error && isLoading && rows.length === 0 && <StorageSkeleton />}
      {!error && !isLoading && rows.length === 0 && (
        <StorageEmptyState
          icon={History}
          description={filtered ? t("storage.movements.emptyFiltered") : t("storage.movements.empty")}
          action={
            filtered ? (
              <Button variant="outline" size="sm" onClick={clear}>
                {t("common.clearAll")}
              </Button>
            ) : undefined
          }
        />
      )}
      {rows.length > 0 && (
        <>
          {/* Phone: one card per movement, so nothing (the undo menu included) is scrolled off. */}
          <ul className={cn("space-y-1.5 sm:hidden", isRefreshing && "opacity-70")}>
            {rows.map((m) => (
              <MovementCard key={m.id} movement={m} {...actions(m)} />
            ))}
          </ul>
          <div className={cn("hidden overflow-x-auto rounded-md border bg-card sm:block", isRefreshing && "opacity-70")}>
            <table className={TBL}>
              <thead>
                <tr>
                  <th className={TH}>{t("storage.movements.when")}</th>
                  <th className={TH}>{t("storage.movements.who")}</th>
                  <th className={TH}>{t("storage.movements.what")}</th>
                  <th className={TH}>{t("storage.stock.part")}</th>
                  <th className={TH}>{t("storage.stock.where")}</th>
                  <th className={TH}>{t("storage.movements.linked")}</th>
                  <th className={cn(TH, "text-end")}>{t("stock.value")}</th>
                  <th className={TH}>
                    <span className="sr-only">{t("storage.movements.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <MovementRow key={m.id} movement={m} {...actions(m)} />
                ))}
              </tbody>
            </table>
          </div>
          {meta && (
            <PaginationBar
              currentPage={meta.currentPage}
              lastPage={meta.lastPage}
              onPageChange={(page) => onFiltersChange({ page: page > 1 ? page : null })}
              disabled={isRefreshing}
            />
          )}
        </>
      )}

      <MistakeConfirm
        movement={confirming}
        onClose={() => setConfirming(null)}
        onDone={() => {
          setConfirming(null);
          onChanged();
        }}
      />

      {editing && canEditMovement(editing) && (
        <StockActionDialog
          key={editing.id}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          type={editing.type.value as PostableStockMovementType}
          parts={parts}
          locations={locations}
          heldLocations={heldLocations}
          editing={editing}
          onRecorded={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

interface MovementActionProps {
  canMarkMistaken: boolean;
  canEdit: boolean;
  onMarkMistaken: () => void;
  onEdit: () => void;
}

/** "Edited by Dana" on a new version; "Edited" on the one it replaced (instead of "Mistake"). */
function RevisionBadge({ movement, className }: { movement: StockMovement; className?: string }) {
  const t = useTranslations("maintenanceSystem");
  if (movement.mistaken) {
    return (
      <Badge variant="outline" className={cn("h-4 border-red-500/40 px-1 text-[10px] text-red-700 dark:text-red-400", className)}>
        {movement.replacedById ? t("storage.movements.replacedBy", { id: movement.replacedById }) : t("common.mistaken")}
      </Badge>
    );
  }
  if (!movement.revisionOfId) return null;
  return (
    <Badge variant="outline" className={cn("h-4 px-1 text-[10px] text-muted-foreground", className)}>
      {movement.editedBy
        ? t("storage.movements.editedBy", { name: movement.editedBy.name, id: movement.revisionOfId })
        : t("storage.movements.editedOf", { id: movement.revisionOfId })}
    </Badge>
  );
}

function MovementRow({ movement, ...actions }: { movement: StockMovement } & MovementActionProps) {
  const summary = summarizeMovement(movement);
  const struck = movement.mistaken && "line-through decoration-muted-foreground/60";

  return (
    <tr className={cn(movement.mistaken && "bg-muted/30 text-muted-foreground")}>
      <td className={cn(TD, "whitespace-nowrap tabular-nums")}>
        {formatWireDateTime(movement.movedAt, { dateTimePattern: "MMM d, yyyy h:mm a" })}
      </td>
      <td className={TD}>
        <MovementPeople movement={movement} />
      </td>
      <td className={TD}>
        <MovementTypeLabel type={movement.type.value} serverLabel={movement.type.label} className={cn("font-medium", struck)} />
        <RevisionBadge movement={movement} className="mt-1 block w-fit" />
      </td>
      <td className={cn(TD, struck)}>
        <ul className="space-y-0.5">
          {summary.parts.map((p) => (
            <li key={p.id}>
              <span className="font-medium">{p.name}</span>{" "}
              <span className="tabular-nums text-muted-foreground">× {formatQuantity(p.quantity)}</span>
            </li>
          ))}
        </ul>
        {summary.serials.length > 0 && <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{summary.serials.join(", ")}</p>}
      </td>
      <td className={cn(TD, struck)}>
        <WhereCell from={summary.from} to={summary.to} />
      </td>
      <td className={TD}>
        <MovementLinks movement={movement} />
      </td>
      <td className={cn(TD, "text-end tabular-nums", struck)}>{movement.totalCost ? formatMoney(movement.totalCost) : "—"}</td>
      <td className={cn(TD, "text-end")}>
        <MovementActions movement={movement} {...actions} />
      </td>
    </tr>
  );
}

/** Who did it, and who wrote it down when that was somebody else. */
function MovementPeople({ movement }: { movement: StockMovement }) {
  const t = useTranslations("maintenanceSystem");
  const { by, recordedBy } = movementPeople(movement);
  return (
    <>
      {by ?? "—"}
      {recordedBy && <span className="block text-[11px] text-muted-foreground">{t("storage.movements.recordedBy", { name: recordedBy })}</span>}
    </>
  );
}

/** What a movement is linked to: the ticket, the payment, the stock count, the movement it cancels. */
function MovementLinks({ movement }: { movement: StockMovement }) {
  const t = useTranslations("maintenanceSystem");
  const locale = useLocale();
  return (
    <>
      {movement.ticketIssue && (
        <Link
          href={`/${locale}/dashboard/maintenance-tickets/${movement.ticketIssue.ticketId}?issue=${movement.ticketIssue.id}`}
          className="block hover:underline"
        >
          {t("storage.issue.line", { ticket: movement.ticketIssue.ticketId, store: movement.ticketIssue.storeNumber ?? "—" })}
          <span className="block truncate text-[11px] text-muted-foreground">{movement.ticketIssue.title}</span>
        </Link>
      )}
      {movement.payment && (
        <span className="block">{t("storage.movements.payment", { id: movement.payment.id, name: movement.payment.paidToName ?? "—" })}</span>
      )}
      {movement.stockCountId && (
        <Link href={`/${locale}/dashboard/storage/counts/${movement.stockCountId}`} className="block hover:underline">
          {t("storage.movements.count", { id: movement.stockCountId })}
        </Link>
      )}
      {movement.reversalOfId && <span className="block">{t("storage.movements.cancels", { id: movement.reversalOfId })}</span>}
    </>
  );
}

function MovementActions({ movement, canMarkMistaken, canEdit, onMarkMistaken, onEdit }: { movement: StockMovement } & MovementActionProps) {
  const t = useTranslations("maintenanceSystem");
  const undo = canMarkMistaken && canMarkMovementMistaken(movement);
  const edit = canEdit && canEditMovement(movement);
  if (!undo && !edit) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={t("storage.movements.actionsFor", { id: movement.id })}>
          <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {edit && (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil className="me-2 h-3.5 w-3.5" aria-hidden="true" />
            {t("storage.movements.edit")}
          </DropdownMenuItem>
        )}
        {undo && (
          <DropdownMenuItem onSelect={onMarkMistaken} className="text-destructive focus:text-destructive">
            <Undo2 className="me-2 h-3.5 w-3.5" aria-hidden="true" />
            {t("common.markAsMistake")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A movement as a card, for phones: what happened and when, the parts, where, links, value, undo. */
function MovementCard({ movement, ...actions }: { movement: StockMovement } & MovementActionProps) {
  const summary = summarizeMovement(movement);
  const struck = movement.mistaken && "line-through decoration-muted-foreground/60";

  return (
    <li className={cn("space-y-1.5 rounded-md border bg-card px-3 py-2.5 text-sm", movement.mistaken && "bg-muted/30 text-muted-foreground")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <MovementTypeLabel type={movement.type.value} serverLabel={movement.type.label} className={cn("font-medium", struck)} />
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {formatWireDateTime(movement.movedAt, { dateTimePattern: "MMM d, yyyy h:mm a" })}
          </p>
          <div className="text-xs">
            <MovementPeople movement={movement} />
          </div>
        </div>
        <span className={cn("shrink-0 tabular-nums", struck)}>{movement.totalCost ? formatMoney(movement.totalCost) : "—"}</span>
        <MovementActions movement={movement} {...actions} />
      </div>
      <RevisionBadge movement={movement} />
      <ul className={cn("space-y-0.5", struck)}>
        {summary.parts.map((p) => (
          <li key={p.id}>
            <span className="font-medium">{p.name}</span>{" "}
            <span className="tabular-nums text-muted-foreground">× {formatQuantity(p.quantity)}</span>
          </li>
        ))}
      </ul>
      {summary.serials.length > 0 && <p className="font-mono text-[10px] text-muted-foreground">{summary.serials.join(", ")}</p>}
      <div className={cn("text-xs text-muted-foreground", struck)}>
        <WhereCell from={summary.from} to={summary.to} />
      </div>
      <div className="text-xs">
        <MovementLinks movement={movement} />
      </div>
    </li>
  );
}

function WhereCell({ from, to }: { from: string[]; to: string[] }) {
  if (from.length && to.length) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        {from.join(", ")}
        <ArrowRight className="h-3 w-3 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
        {to.join(", ")}
      </span>
    );
  }
  return <span>{[...from, ...to].join(", ") || "—"}</span>;
}

function MistakeConfirm({ movement, onClose, onDone }: { movement: StockMovement | null; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("maintenanceSystem");
  const { markMistaken } = useStorageWrites();

  async function confirm() {
    if (!movement) return;
    try {
      await markMistaken.run(movement.id);
      toast.success(t("storage.movements.markedMistake"));
      onDone();
    } catch (err) {
      if (!isCancelled(err)) toast.error(err instanceof Error ? err.message : t("common.saveError"));
    }
  }

  return (
    <AlertDialog open={movement != null} onOpenChange={(open) => !open && !markMistaken.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-heading font-semibold">{t("common.markAsMistake")}</AlertDialogTitle>
          <AlertDialogDescription>{t("storage.movements.mistakeBody")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={markMistaken.isPending}>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            disabled={markMistaken.isPending}
            onClick={(e) => {
              e.preventDefault();
              void confirm();
            }}
          >
            {markMistaken.isPending && <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {t("common.markAsMistake")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
