"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, Monitor } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MediaGrid } from "@/components/screen-project/media-library/media-grid";
import { cn } from "@/lib/utils";
import type { LibraryStation, LibraryStore } from "@/types/screen-media-library.types";

/** Stores open on their own while there are this few; more start folded (each grid loads its thumbnails). */
const OPEN_BY_DEFAULT_UP_TO = 2;

interface StoreMediaListProps {
  stores: LibraryStore[];
  storeLabel: (storeNumber: string) => string;
  busyIds: Set<number>;
  onSetPrimary: (ids: number[]) => void;
  onDelete: (ids: number[]) => void;
}

/** Every station of every store shown, each with the same media grid as the per-station library. */
export function StoreMediaList({ stores, storeLabel, busyIds, onSetPrimary, onDelete }: StoreMediaListProps) {
  return (
    <div className="space-y-3">
      {stores.map((store) => (
        <StoreSection
          key={store.store_number}
          store={store}
          label={storeLabel(store.store_number)}
          defaultOpen={stores.length <= OPEN_BY_DEFAULT_UP_TO}
          busyIds={busyIds}
          onSetPrimary={onSetPrimary}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}

interface StoreSectionProps extends Omit<StoreMediaListProps, "stores" | "storeLabel"> {
  store: LibraryStore;
  label: string;
  defaultOpen: boolean;
}

function StoreSection({ store, label, defaultOpen, busyIds, onSetPrimary, onDelete }: StoreSectionProps) {
  const t = useTranslations("screenMediaLibrary");
  const [open, setOpen] = useState(defaultOpen);
  const mediaCount = store.stations.reduce((sum, s) => sum + s.media.length, 0);
  const bodyId = `store-media-${store.store_number}`;

  return (
    <section className="rounded-xl border bg-card shadow-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-3 text-start"
      >
        <span className="min-w-0">
          <span className="block truncate font-heading text-sm font-semibold">{label}</span>
          <span className="block text-xs text-muted-foreground tabular-nums">
            {t("stationsCount", { count: store.stations.length })} · {t("mediaCount", { count: mediaCount })}
          </span>
        </span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div id={bodyId} className="border-t px-5 py-4">
          {store.stations.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noStations")}</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {store.stations.map((station) => (
                <StationBlock
                  key={station.id}
                  station={station}
                  busyIds={busyIds}
                  onSetPrimary={onSetPrimary}
                  onDelete={onDelete}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

interface StationBlockProps extends Omit<StoreMediaListProps, "stores" | "storeLabel"> {
  station: LibraryStation;
}

function StationBlock({ station, busyIds, onSetPrimary, onDelete }: StationBlockProps) {
  const t = useTranslations("screenMediaLibrary");
  const primary = station.media.find((m) => m.is_primary);

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 truncate text-sm font-medium">
            <Monitor className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="truncate">{station.name}</span>
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {primary ? t("primaryIs", { name: primary.file_name }) : t("noPrimary")}
          </p>
        </div>
        {station.type === "drive_through" && <Badge variant="outline">{t("driveThru")}</Badge>}
      </div>
      <MediaGrid
        items={station.media}
        isLoading={false}
        isDeleting={station.media.some((m) => busyIds.has(m.id))}
        onSetPrimary={(id) => onSetPrimary([id])}
        onDelete={onDelete}
      />
    </div>
  );
}
