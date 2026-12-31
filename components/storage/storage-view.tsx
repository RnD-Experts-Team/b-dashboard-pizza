"use client";

import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth/use-auth";
import { usePartCategories } from "@/lib/hooks/use-maintenance-catalog";
import { useHeldStock, usePartsCatalog, useStorageLocationList } from "@/lib/hooks/use-storage";
import type { StockActionId } from "@/lib/storage/stock-actions";
import {
  STORAGE_TABS,
  TAB_PARAM_KEYS,
  categoryParam,
  countStatusParam,
  idParam,
  parseStorageTab,
  patchParams,
  readMovementFilters,
  type ParamPatch,
} from "@/lib/storage/storage-url";
import { HeldTab } from "./held-tab";
import { CategoriesTab } from "./categories-tab";
import { CountsTab } from "./counts-tab";
import { LocationsTab } from "./locations-tab";
import { MovementsTab } from "./movements-tab";
import { PartFormDialog } from "./part-form-dialog";
import { PartSheet } from "./part-sheet";
import { RecordStockMenu, StockActionHost, type PendingStockAction } from "./record-stock-menu";
import { StockTab } from "./stock-tab";
import type { Part } from "@/types/maintenance-system";

/**
 * Storage (docs/MAINTENANCE-UI.md §6): Stock · Categories · Movements · Stock
 * counts · Locations, `?tab=` and each tab's filters in the URL. The one primary
 * action is "Record stock" (Stock and Movements); the other tabs carry their
 * own (Start a count, Add location).
 *
 * GLOBAL, not store-scoped: no permission probe passes a store id.
 */

const MAINTENANCE = "Maintenance";

export function StorageView() {
  const t = useTranslations("maintenanceSystem");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { canAccessRoute } = useAuth();

  const can = (method: string, path: string) => canAccessRoute({ service: MAINTENANCE, method, path });
  const canRecordMovements = can("POST", "/stock-movements");
  const canRecordPayments = can("POST", "/payments");
  const canMarkMistaken = can("POST", "/stock-movements/*/mistaken");
  const canEditMovements = can("POST", "/stock-movements/*/edit");
  const canReadTechnicians = can("GET", "/technicians");
  const canManageLocations = can("POST", "/storage-locations");
  const canSetSpot = can("PUT", "/stock-balances/*/place");
  const canDeclareSpots = can("POST", "/storage-locations/*/place-levels/*/values");
  const canEditParts = can("PATCH", "/parts/*");
  const canAddParts = can("POST", "/parts");
  const canStartCount = can("POST", "/stock-counts");
  const canAddPhotos = can("POST", "/parts/*/attachments");
  const canAddCategories = can("POST", "/part-categories");
  const canRenameCategories = can("PATCH", "/part-categories/*");
  const canDeleteCategories = can("DELETE", "/part-categories/*");

  const tab = parseStorageTab(params.get("tab"));
  const { parts, refresh: refreshParts, setData: setParts } = usePartsCatalog();
  const locationList = useStorageLocationList();
  const categoryList = usePartCategories();
  const refreshCategories = categoryList.refresh;
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState<PendingStockAction | null>(null);
  const [addingPart, setAddingPart] = useState(false);
  const heldStock = useHeldStock(revision);
  const { held, own } = heldStock;
  // A technician uses only what he has with him; the office records for anybody.
  const heldLocations = useMemo(
    () => held.filter((h) => canReadTechnicians || h === own).map((h) => ({ id: h.storageLocationId, name: h.technician.name, own: h === own })),
    [held, own, canReadTechnicians],
  );

  // After any write: the lists reload, and so does what each category holds.
  const bump = useCallback(() => {
    setRevision((r) => r + 1);
    void refreshCategories();
  }, [refreshCategories]);

  const setParams = useCallback(
    (patch: ParamPatch, mode: "push" | "replace" = "replace") => {
      const qs = patchParams(new URLSearchParams(params.toString()), patch);
      const url = `${pathname}${qs}`;
      if (mode === "push") router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [params, pathname, router],
  );

  const changeTab = (next: string, extra: ParamPatch = {}) => {
    const target = parseStorageTab(next);
    const cleared = Object.fromEntries(
      STORAGE_TABS.filter((name) => name !== target).flatMap((name) => TAB_PARAM_KEYS[name].map((key) => [key, null])),
    );
    setParams({ ...cleared, tab: target === "stock" ? null : target, ...extra }, "push");
  };

  /** "Add zones and shelves": the Locations tab, on that location (closes the part sheet). */
  const openLocationSpots = (locationId: number) => {
    setPending(null);
    changeTab("locations", { location: locationId, p: null });
  };

  const openPartId = idParam(params.get("p")) ?? null;
  const movementFilters = useMemo(() => readMovementFilters(params), [params]);

  const onPartSaved = (saved: Part) => {
    setParts((prev) => {
      const list = prev ?? [];
      return list.some((p) => p.id === saved.id) ? list.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...list];
    });
    void refreshParts();
    bump();
  };

  const pick = (id: StockActionId, partId?: number) => {
    // Picked from what somebody has with them, not from the shelves.
    if (id === "brought_back") return changeTab("held", { p: null });
    setPending({ id, prefill: partId ? { partId } : undefined });
  };
  const stockLocationFilter = tab === "stock" ? idParam(params.get("loc")) : undefined;

  const recordMenu =
    tab === "stock" || tab === "held" || tab === "movements" ? (
      <RecordStockMenu onPick={(id) => pick(id)} canRecordMovements={canRecordMovements} canRecordPayments={canRecordPayments} asTechnician={!canReadTechnicians} />
    ) : null;

  return (
    <div className="space-y-6">
      <PageHeader title={t("pages.storage")} description={t("storage.page.description")}>
        {recordMenu}
      </PageHeader>

      <Tabs value={tab} onValueChange={(next) => changeTab(next)}>
        <div className="-mx-1 overflow-x-auto px-1">
          <TabsList className="h-auto w-max flex-nowrap gap-1 p-1">
            {STORAGE_TABS.map((name) => (
              <TabsTrigger key={name} value={name}>
                {t(`stock.tabs.${name}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="stock" className="mt-4">
          {tab === "stock" && (
            <StockTab
              search={params.get("q") ?? ""}
              locationId={stockLocationFilter}
              category={categoryParam(params.get("cat"))}
              categories={categoryList.categories}
              uncategorized={categoryList.uncategorized}
              onFiltersChange={setParams}
              parts={parts}
              locations={locationList.all}
              onOpenPart={(id) => setParams({ p: id }, "push")}
              onAddPart={canAddParts ? () => setAddingPart(true) : undefined}
              onRecordOpening={canRecordMovements ? () => pick("opening_stock") : undefined}
              canSetSpot={canSetSpot}
              canDeclareSpots={canDeclareSpots}
              onSetUpSpots={canManageLocations ? openLocationSpots : undefined}
              revision={revision}
            />
          )}
        </TabsContent>

        <TabsContent value="held" className="mt-4">
          {tab === "held" && (
            <HeldTab
              held={held}
              ownId={own?.technician.id ?? null}
              canRecord={canRecordMovements}
              canRecordForAll={canReadTechnicians}
              isLoading={heldStock.isLoading}
              error={heldStock.error}
              onRetry={() => void heldStock.refresh()}
              onTake={() => pick("taken")}
              onRecord={(id, prefill) => setPending({ id, prefill })}
              onOpenPart={(id) => setParams({ p: id }, "push")}
            />
          )}
        </TabsContent>

        <TabsContent value="categories" className="mt-4">
          {tab === "categories" && (
            <CategoriesTab
              categories={categoryList.categories}
              uncategorized={categoryList.uncategorized}
              isLoading={categoryList.isLoading}
              error={categoryList.error}
              onRetry={() => void categoryList.refresh()}
              onOpen={(cat) => changeTab("stock", { cat })}
              canAdd={canAddCategories}
              canRename={canRenameCategories}
              canDelete={canDeleteCategories}
              onChanged={() => {
                void categoryList.refresh();
                void refreshParts();
              }}
            />
          )}
        </TabsContent>

        <TabsContent value="movements" className="mt-4">
          {tab === "movements" && (
            <MovementsTab
              filters={movementFilters}
              onFiltersChange={setParams}
              parts={parts}
              locations={locationList.all}
              heldLocations={heldLocations}
              canMarkMistaken={canMarkMistaken}
              canEdit={canEditMovements}
              canFilterByTechnician={canReadTechnicians}
              revision={revision}
              onChanged={bump}
            />
          )}
        </TabsContent>

        <TabsContent value="counts" className="mt-4">
          {tab === "counts" && (
            <CountsTab
              locationId={idParam(params.get("loc"))}
              status={countStatusParam(params.get("status"))}
              onFiltersChange={setParams}
              locations={locationList.all}
              liveLocations={locationList.live}
              canStart={canStartCount}
              revision={revision}
            />
          )}
        </TabsContent>

        <TabsContent value="locations" className="mt-4">
          {tab === "locations" && (
            <LocationsTab
              locations={locationList.all}
              isLoading={locationList.isLoading}
              error={locationList.error}
              onRetry={() => void locationList.refresh()}
              selectedId={idParam(params.get("location"))}
              onSelect={(id) => setParams({ location: id })}
              canManage={canManageLocations}
              onChanged={() => void locationList.refresh()}
            />
          )}
        </TabsContent>
      </Tabs>

      <PartSheet
        partId={openPartId}
        onOpenChange={(open) => !open && setParams({ p: null })}
        parts={parts}
        onPartSaved={onPartSaved}
        onRecord={(id, partId) => pick(id, partId)}
        canEdit={canEditParts}
        canAddPhotos={canAddPhotos}
        canRecordMovements={canRecordMovements}
        canRecordPayments={canRecordPayments}
        asTechnician={!canReadTechnicians}
        canSetSpot={canSetSpot}
        canDeclareSpots={canDeclareSpots}
        onSetUpSpots={canManageLocations ? openLocationSpots : undefined}
        onStockChanged={bump}
        revision={revision}
      />

      <PartFormDialog
        open={addingPart}
        onOpenChange={setAddingPart}
        catalog={parts}
        locations={locationList.live}
        canAddPhotos={canAddPhotos}
        canDeclareSpots={canDeclareSpots}
        onSetUpSpots={canManageLocations ? openLocationSpots : undefined}
        onSaved={(saved) => {
          onPartSaved(saved);
          setParams({ p: saved.id }, "push");
        }}
      />

      <StockActionHost
        pending={pending}
        onClose={() => setPending(null)}
        parts={parts}
        locations={locationList.live}
        heldLocations={heldLocations}
        defaultLocationId={stockLocationFilter}
        canNameTechnician={canReadTechnicians}
        canSetSpot={canSetSpot}
        canDeclareSpots={canDeclareSpots}
        onSetUpSpots={canManageLocations ? openLocationSpots : undefined}
        onRecorded={() => {
          setPending(null);
          bump();
        }}
      />
    </div>
  );
}
