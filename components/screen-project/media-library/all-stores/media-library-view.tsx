"use client";

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Film, RefreshCw, Search, ShieldOff } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StoreMultiSelect, type StoreOption } from "@/components/business-reports/store-multi-select";
import { useAuthStore } from "@/lib/auth/auth.store";
import { libraryErrorMessage, useScreenMediaLibrary } from "@/lib/hooks/use-screen-media-library";
import type { StoreSelection } from "@/types/business-reports.types";
import type { SendToStoresOptions } from "@/types/screen-media-library.types";
import { RecentUploads } from "./recent-uploads";
import { SendToStoresCard } from "./send-to-stores-card";
import { StoreMediaList } from "./store-media-list";

/** The rule every page call is checked against, per store (pizzasys: `screens media`, scoped). */
export const MEDIA_LIBRARY_RULE = { service: "Screens", method: "GET", path: "/media-library" } as const;

/**
 * Screen Project media library across stores, for holders of `screens media`: send one file to
 * many stores (uploaded once, copied by the server to each store), make it the primary, and see
 * and control every station's media at the stores the viewer holds the permission at.
 */
export function MediaLibraryView() {
  const t = useTranslations("screenMediaLibrary");
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const canAccessRoute = useAuthStore((s) => s.canAccessRoute);

  // Only stores where the permission is held: one refused store refuses the whole request.
  // The API speaks store NUMBERS ("03795-00001").
  const storeOptions: StoreOption[] = useMemo(
    () =>
      (overviewStores ?? [])
        .filter((s) => s.isActive && s.storeId)
        .filter((s) => canAccessRoute({ ...MEDIA_LIBRARY_RULE, storeId: s.id }))
        .map((s) => ({ id: s.storeId as string, name: s.name ? `${s.storeId} · ${s.name}` : (s.storeId as string) })),
    [overviewStores, canAccessRoute],
  );
  const labels = useMemo(() => new Map(storeOptions.map((o) => [o.id, o.name])), [storeOptions]);
  const storeLabel = useCallback((n: string) => labels.get(n) ?? n, [labels]);

  const [selection, setSelection] = useState<StoreSelection>("all");
  const [search, setSearch] = useState("");
  const stores = useMemo(
    () => (selection === "all" ? storeOptions.map((o) => o.id) : selection),
    [selection, storeOptions],
  );

  const library = useScreenMediaLibrary(stores);

  const run = useCallback(
    async (action: () => Promise<void>, done: string) => {
      try {
        await action();
        toast.success(done);
      } catch (err) {
        toast.error(libraryErrorMessage(err, t("actionFailed")));
      }
    },
    [t],
  );
  const setPrimary = (ids: number[]) => void run(() => library.setPrimary(ids), t("primaryDone"));
  const remove = (ids: number[]) => void run(() => library.remove(ids), t("deleteDone"));
  const send = (files: File[], options: SendToStoresOptions) => {
    toast.info(t("sentToast", { file: files.map((f) => f.name).join(", "), count: options.stores.length }));
    void library.sendToStores(files, options);
  };

  const query = search.trim().toLowerCase();
  const shownStores = (library.data?.stores ?? []).filter(
    (s) => !query || storeLabel(s.store_number).toLowerCase().includes(query),
  );

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("description")}>
        <Button
          variant="outline"
          onClick={() => void library.refetch()}
          disabled={library.isLoading || stores.length === 0}
        >
          <RefreshCw className={library.isLoading ? "me-2 h-4 w-4 animate-spin" : "me-2 h-4 w-4"} aria-hidden="true" />
          {t("refresh")}
        </Button>
      </PageHeader>

      {storeOptions.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
          <ShieldOff className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="max-w-sm text-sm text-muted-foreground">{t("noAccess")}</p>
        </div>
      ) : (
        <>
          <SendToStoresCard storeOptions={storeOptions} storeLabel={storeLabel} jobs={library.jobs} onSend={send} />

          {library.data && (
            <RecentUploads
              broadcasts={library.data.broadcasts}
              storeLabel={storeLabel}
              mediaOf={library.mediaOfBroadcast}
              busyIds={library.busyIds}
              onSetPrimary={setPrimary}
              onDelete={remove}
            />
          )}

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-heading text-base font-semibold">{t("storesTitle")}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t("searchStores")}
                    aria-label={t("searchStores")}
                    className="h-8 w-48 ps-8 text-sm"
                  />
                </div>
                <StoreMultiSelect options={storeOptions} value={selection} onChange={setSelection} />
              </div>
            </div>

            {stores.length === 0 && <EmptyNote text={t("pickStores")} />}
            {stores.length > 0 && library.error && (
              <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-16 text-center">
                <p className="max-w-sm text-sm text-muted-foreground">
                  {library.error === "forbidden" ? t("forbidden") : t("loadError")}
                </p>
                <Button variant="outline" size="sm" onClick={() => void library.refetch()}>{t("retry")}</Button>
              </div>
            )}
            {stores.length > 0 && !library.error && !library.data && <ListSkeleton />}
            {library.data && !library.error && shownStores.length === 0 && query && <EmptyNote text={t("noMatch")} />}
            {library.data && !library.error && shownStores.length > 0 && (
              <div className={library.isLoading ? "opacity-60 transition-opacity" : "transition-opacity"}>
                <StoreMediaList
                  stores={shownStores}
                  storeLabel={storeLabel}
                  busyIds={library.busyIds}
                  onSetPrimary={setPrimary}
                  onDelete={remove}
                />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-16 text-center">
      <Film className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

const SKELETON_ROWS = 3;

function ListSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: SKELETON_ROWS }, (_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
    </div>
  );
}
