"use client";

import { useState } from "react";
import { Backpack, MoreHorizontal, PackageCheck, PackageX, Wrench } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { decimalOr0, formatQuantity } from "@/lib/maintenance/money";
import { PART_UNITS, vocabEntry, vocabText } from "@/lib/maintenance/vocabulary";
import { formatWireDateTime } from "@/lib/utils/date-display";
import type { HeldItem, HeldStock } from "@/types/storage.types";
import type { StockActionPrefill } from "./stock-action-dialog";
import { PartThumb, StorageEmptyState, StorageErrorState, StorageSkeleton } from "./storage-shared";

/**
 * "With technicians": the parts each one took and has not used or brought back
 * yet, his own first. Every row ends the part's trip: used on a ticket, back
 * on a shelf, or damaged or lost.
 */

const SHOWN = 5;

export type HeldAction = "used" | "brought_back" | "damaged_lost";

export interface HeldTabProps {
  held: readonly HeldStock[];
  /** The signed-in technician's own row, if he is one. */
  ownId: number | null;
  /** The office records for everybody; a technician only for himself. */
  canRecordForAll: boolean;
  canRecord: boolean;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  onTake: () => void;
  onRecord: (action: HeldAction, prefill: StockActionPrefill) => void;
  onOpenPart: (partId: number) => void;
}

export function HeldTab({ held, ownId, canRecordForAll, canRecord, isLoading, error, onRetry, onTake, onRecord, onOpenPart }: HeldTabProps) {
  const t = useTranslations("maintenanceSystem");
  const people = held.filter((h) => h.items.length > 0).sort((a, b) => Number(b.technician.id === ownId) - Number(a.technician.id === ownId));

  if (error && !held.length) return <StorageErrorState message={error.message} onRetry={onRetry} />;
  if (isLoading && !held.length) return <StorageSkeleton />;
  if (!people.length) {
    return (
      <StorageEmptyState
        icon={Backpack}
        description={t("storage.held.empty")}
        action={
          canRecord ? (
            <Button variant="outline" size="sm" onClick={onTake}>
              <Backpack className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("stock.actions.taken.label")}
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="grid items-start gap-3 xl:grid-cols-2">
      {people.map((person) => (
        <PersonCard
          key={person.technician.id}
          person={person}
          own={person.technician.id === ownId}
          canRecord={canRecord && (canRecordForAll || person.technician.id === ownId)}
          onRecord={onRecord}
          onOpenPart={onOpenPart}
        />
      ))}
    </div>
  );
}

function PersonCard({
  person,
  own,
  canRecord,
  onRecord,
  onOpenPart,
}: {
  person: HeldStock;
  own: boolean;
  canRecord: boolean;
  onRecord: HeldTabProps["onRecord"];
  onOpenPart: (partId: number) => void;
}) {
  const t = useTranslations("maintenanceSystem");
  const [all, setAll] = useState(false);
  const rows = all ? person.items : person.items.slice(0, SHOWN);

  return (
    <section className={cn("rounded-lg border bg-card", own && "border-primary/50")}>
      <header className="flex items-baseline justify-between gap-3 border-b px-3 py-2.5">
        <h2 className="font-heading text-sm font-semibold">{own ? t("storage.held.withYou") : person.technician.name}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{t("storage.held.count", { count: person.items.length })}</span>
      </header>
      <ul className={cn("divide-y", all && "max-h-[32rem] overflow-y-auto")}>
        {rows.map((item) => (
          <HeldRow
            key={item.part.id}
            item={item}
            canRecord={canRecord}
            onOpen={() => onOpenPart(item.part.id)}
            onRecord={(action) =>
              onRecord(action, {
                partId: item.part.id,
                technicianId: person.technician.id,
                heldLocationId: person.storageLocationId,
                ...(action === "brought_back" ? {} : { locationId: person.storageLocationId }),
              })
            }
          />
        ))}
      </ul>
      {person.items.length > SHOWN && (
        <Button variant="ghost" size="sm" className="w-full rounded-t-none border-t text-xs" onClick={() => setAll(!all)}>
          {all ? t("storage.held.showLess") : t("storage.held.showAll", { count: person.items.length })}
        </Button>
      )}
    </section>
  );
}

function HeldRow({ item, canRecord, onOpen, onRecord }: { item: HeldItem; canRecord: boolean; onOpen: () => void; onRecord: (action: HeldAction) => void }) {
  const t = useTranslations("maintenanceSystem");
  const { part } = item;
  const short = decimalOr0(item.quantity) < 0;
  const details = [
    part.code ? `#${part.code}` : null,
    item.serials.length ? item.serials.join(", ") : null,
    item.lastTakenAt ? t("storage.held.taken", { date: formatWireDateTime(item.lastTakenAt, { dateTimePattern: "MMM d, h:mm a" }) }) : null,
  ].filter(Boolean);

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 basis-52 items-center gap-3 text-start">
        <PartThumb part={part} />
        <span className="min-w-0">
          <span className="block text-sm font-medium">{[part.name, part.nameAr].filter(Boolean).join(" · ")}</span>
          <span className="block text-[11px] text-muted-foreground tabular-nums">{details.join(" · ")}</span>
        </span>
      </button>
      <span className={cn("text-sm font-semibold tabular-nums", short && "text-red-600 dark:text-red-400")}>
        {formatQuantity(item.quantity)}{" "}
        <span className="text-[11px] font-normal text-muted-foreground">{vocabText(t, vocabEntry(PART_UNITS, part.unit ?? "each"))}</span>
      </span>
      {canRecord && !short && (
        <span className="ms-auto flex items-center gap-1.5">
          <Button size="sm" variant="outline" className="h-9" onClick={() => onRecord("used")}>
            <Wrench className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t("storage.held.use")}
          </Button>
          <Button size="sm" variant="outline" className="h-9" onClick={() => onRecord("brought_back")}>
            <PackageCheck className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t("storage.held.bringBack")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="h-9 w-9" aria-label={t("storage.held.more", { part: part.name })}>
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onRecord("damaged_lost")}>
                <PackageX className="me-2 h-3.5 w-3.5" aria-hidden="true" />
                {t("stock.actions.damaged_lost.label")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      )}
    </li>
  );
}
