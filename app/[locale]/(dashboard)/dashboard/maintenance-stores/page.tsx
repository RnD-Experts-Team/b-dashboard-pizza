"use client";

import { Suspense, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Lock, Plus, Settings2, Store as StoreIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { PizzaLoader } from "@/components/shared/pizza-loader";
import { SearchableSelect } from "@/components/shared/searchable-select";
import { useQueryParams } from "@/components/maintenance-technicians/use-query-params";
import { useStoreNumberOptions, type StoreNumberOption } from "@/components/maintenance-technicians/use-store-options";
import { EquipmentFormDialog } from "@/components/maintenance-store-profile/equipment-form-dialog";
import { EquipmentTab } from "@/components/maintenance-store-profile/equipment-tab";
import { ManageDialog } from "@/components/maintenance-store-profile/manage-dialog";
import { OtherIssuesTab } from "@/components/maintenance-store-profile/other-issues-tab";
import { PastEquipmentTab } from "@/components/maintenance-store-profile/past-equipment-tab";
import { EmptyState, ListSkeleton, LoadError } from "@/components/maintenance-store-profile/states";
import { useStorePermissions } from "@/components/maintenance-store-profile/use-store-permissions";
import { StoreBanner } from "@/components/maintenance-store-profile/store-banner";
import { UtilitiesTab } from "@/components/maintenance-store-profile/utilities-tab";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useStoreProfile } from "@/lib/hooks/use-maintenance-store-profile";
import { useSelectedStoreStore } from "@/lib/store";

const TABS = ["equipment", "other", "utilities", "past"] as const;
type Tab = (typeof TABS)[number];

/** `/dashboard/maintenance-stores?store=NUMBER&tab=` — what each store has. */
function StoreProfilePage() {
  const t = useTranslations("maintenanceSystem.storeProfile");
  const { get, set } = useQueryParams();
  const stores = useStoreNumberOptions();
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const rulesLoaded = useAuthStore((s) => s.authRules.length > 0);
  const selectedStore = useSelectedStoreStore((s) => s.selectedStore);

  const known = (number: string | undefined) => (number && stores.some((s) => s.value === number) ? number : undefined);
  const store = known(get("store")) ?? known(selectedStore?.storeId) ?? stores[0]?.value ?? null;
  // Auth rules are scoped by the numeric id; the API takes the store number.
  const overviewStore = overviewStores?.find((s) => s.storeId === store);
  const storeId = overviewStore?.id ?? selectedStore?.id ?? overviewStores?.[0]?.id;
  const can = useStorePermissions(storeId);

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("description")}>
        <SearchableSelect
          ariaLabel={t("storeLabel")}
          options={stores}
          value={store ?? ""}
          onChange={(next) => set({ store: next }, { push: true })}
          placeholder={t("pickStore")}
          searchPlaceholder={t("searchStore")}
          className="w-full sm:w-72"
        />
      </PageHeader>

      {!store ? (
        <EmptyState icon={StoreIcon}>{t("noStores")}</EmptyState>
      ) : rulesLoaded && !can.view ? (
        <EmptyState icon={Lock}>{t("noAccess")}</EmptyState>
      ) : (
        // Keyed by store: nothing of the last store stays on screen.
        <StoreContent key={store} store={store} name={overviewStore?.name || null} stores={stores} can={can} />
      )}
    </div>
  );
}

function StoreContent({
  store,
  name,
  stores,
  can,
}: {
  store: string;
  name: string | null;
  stores: StoreNumberOption[];
  can: ReturnType<typeof useStorePermissions>;
}) {
  const t = useTranslations("maintenanceSystem.storeProfile");
  const params = useParams();
  const locale = (params?.locale as string) ?? "en";
  const router = useRouter();
  const { get, set } = useQueryParams();
  const { profile, error, refresh } = useStoreProfile(store);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  /** Goes up when the lists change, so the company picks load again. */
  const [listsVersion, setListsVersion] = useState(0);

  const raw = get("tab") as Tab;
  const tab: Tab = TABS.includes(raw) ? raw : "equipment";
  const unitHref = (id: number) => `/${locale}/dashboard/maintenance-stores/${id}?store=${encodeURIComponent(store)}`;
  const storeLabel = (number: string) => stores.find((s) => s.value === number)?.label ?? number;

  if (!profile) return error ? <LoadError message={error.message} onRetry={() => void refresh()} /> : <ListSkeleton />;

  const counts: Record<Tab, number | null> = {
    equipment: profile.equipment.length,
    other: profile.otherIssues.length,
    utilities: null,
    past: profile.pastEquipment.length,
  };
  const onAdd = can.add ? () => setAdding(true) : undefined;

  return (
    <>
      {error && <LoadError message={error.message} onRetry={() => void refresh()} />}
      <StoreBanner
        store={store}
        name={name}
        address={profile.address}
        photoUrl={profile.photoUrl}
        canEdit={can.editStore}
        onSaved={refresh}
      />
      <Tabs value={tab} onValueChange={(next) => set({ store, tab: next === "equipment" ? null : next }, { push: true })}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="-mx-1 max-w-full overflow-x-auto px-1">
            <TabsList className="h-auto w-max flex-nowrap gap-1 p-1">
              {TABS.map((key) => (
                <TabsTrigger key={key} value={key}>
                  {t(`tabs.${key}`)}
                  {counts[key] != null && <span className="ms-1 text-muted-foreground tabular-nums">({counts[key]})</span>}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <div className="flex flex-wrap gap-2">
            {can.manage && (
              <Button variant="outline" onClick={() => setManaging(true)}>
                <Settings2 className="me-2 h-4 w-4" aria-hidden="true" />
                {t("manage")}
              </Button>
            )}
            {tab === "equipment" && onAdd && profile.equipment.length > 0 && (
              <Button onClick={onAdd}>
                <Plus className="me-2 h-4 w-4" aria-hidden="true" />
                {t("addEquipment")}
              </Button>
            )}
          </div>
        </div>
        <TabsContent value="equipment" className="mt-4">
          <EquipmentTab rows={profile.equipment} unitHref={unitHref} onAdd={onAdd} />
        </TabsContent>
        <TabsContent value="other" className="mt-4">
          <OtherIssuesTab issues={profile.otherIssues} />
        </TabsContent>
        <TabsContent value="utilities" className="mt-4">
          <UtilitiesTab
            key={listsVersion}
            store={store}
            providers={profile.providers}
            canEdit={can.setProviders}
            canAddName={can.addProviderName}
            onSaved={refresh}
          />
        </TabsContent>
        <TabsContent value="past" className="mt-4">
          <PastEquipmentTab rows={profile.pastEquipment} unitHref={unitHref} storeLabel={storeLabel} />
        </TabsContent>
      </Tabs>

      {can.manage && (
        <ManageDialog
          open={managing}
          onOpenChange={setManaging}
          onChanged={() => {
            setListsVersion((v) => v + 1);
            void refresh();
          }}
        />
      )}
      {can.add && (
        <EquipmentFormDialog
          open={adding}
          store={store}
          unit={null}
          canAddPhotos={can.addPhotos}
          onOpenChange={setAdding}
          onSaved={(saved) => router.push(unitHref(saved.id))}
        />
      )}
    </>
  );
}

export default function MaintenanceStoresPage() {
  // useSearchParams needs a Suspense boundary.
  return (
    <Suspense fallback={<PizzaLoader fullScreen={false} />}>
      <StoreProfilePage />
    </Suspense>
  );
}
