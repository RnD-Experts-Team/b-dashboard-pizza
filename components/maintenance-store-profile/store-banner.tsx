"use client";

import { useState } from "react";
import { MapPin, Pencil, Store as StoreIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PhotoDialog } from "./photo-dialog";
import { StoreDetailsDialog } from "./store-details-dialog";

function Address({ address, className }: { address: string; className?: string }) {
  const t = useTranslations("maintenanceSystem.storeProfile");
  return (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("openInMaps", { address })}
      className={cn(
        "inline-flex max-w-full items-start gap-1.5 rounded-sm text-sm underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span dir="auto" className="min-w-0 break-words">{address}</span>
    </a>
  );
}

/** The store itself: its photo across the page with its name and address on it. */
export function StoreBanner({
  store,
  name,
  address,
  photoUrl,
  canEdit,
  onSaved,
}: {
  store: string;
  name: string | null;
  address: string | null;
  photoUrl: string | null;
  canEdit: boolean;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("maintenanceSystem.storeProfile");
  const [editing, setEditing] = useState(false);
  const [viewing, setViewing] = useState(false);
  const title = name ?? store;

  // Nothing beyond what the store picker already says.
  if (!photoUrl && !address && !canEdit) return null;

  return (
    <>
      {photoUrl ? (
        <section className="group relative h-56 overflow-hidden rounded-2xl border bg-muted shadow-sm sm:h-72">
          <button
            type="button"
            onClick={() => setViewing(true)}
            aria-label={t("openPhoto", { name: title })}
            className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- upload URLs from the API, any host */}
            <img
              src={photoUrl}
              alt=""
              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.02] motion-reduce:transform-none"
            />
          </button>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 space-y-1 p-4 text-white sm:p-6">
            {name && <p className="text-sm font-medium tabular-nums text-white/80">{store}</p>}
            <h2 className="font-heading text-2xl font-bold tracking-tight text-balance sm:text-4xl">{title}</h2>
            {address && <Address address={address} className="pointer-events-auto text-white/90" />}
          </div>
          {canEdit && (
            <Button
              size="sm"
              onClick={() => setEditing(true)}
              className="absolute end-3 top-3 border border-white/20 bg-black/55 text-white backdrop-blur-sm hover:bg-black/75"
            >
              <Pencil className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("editStore")}
            </Button>
          )}
        </section>
      ) : (
        <section className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-4 shadow-sm">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-muted">
            <StoreIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 basis-48 space-y-0.5">
            <h2 className="font-heading text-lg font-semibold">{title}</h2>
            {address ? (
              <Address address={address} className="text-muted-foreground" />
            ) : (
              <p className="text-sm text-muted-foreground">{t("noStoreDetails")}</p>
            )}
          </div>
          {canEdit && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="me-2 h-4 w-4" aria-hidden="true" />
              {address ? t("addStorePhoto") : t("addStoreDetails")}
            </Button>
          )}
        </section>
      )}

      <PhotoDialog photo={viewing && photoUrl ? { url: photoUrl, name: title } : null} onClose={() => setViewing(false)} />
      {editing && (
        <StoreDetailsDialog store={store} name={title} address={address} photoUrl={photoUrl} onClose={() => setEditing(false)} onSaved={onSaved} />
      )}
    </>
  );
}
