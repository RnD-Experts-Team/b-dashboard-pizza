"use client";

import { useMemo, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { EntityCombobox } from "@/components/maintenance-payments/entity-combobox";
import { getTicketsFieldErrors } from "@/lib/api/maintenance-tickets-errors";
import { MaintenanceTicketsError } from "@/lib/api/maintenance-error";
import { maintenanceStoreProfileService, useUtilityProviders } from "@/lib/hooks/use-maintenance-store-profile";
import { nameKey, tidyName } from "@/lib/maintenance/names";
import type { StoreProvider } from "@/types/maintenance-system";

/** Who provides each utility. Picking saves straight away. */
export function UtilitiesTab({
  store,
  providers,
  canEdit,
  canAddName,
  onSaved,
}: {
  store: string;
  providers: StoreProvider[];
  canEdit: boolean;
  canAddName: boolean;
  onSaved: () => Promise<void>;
}) {
  return (
    <ul className="divide-y rounded-xl border bg-card shadow-sm">
      {providers.map((row) => (
        <li key={row.utility} className="grid items-center gap-2 px-4 py-3 sm:grid-cols-[10rem_minmax(0,24rem)]">
          <ProviderRow store={store} row={row} canEdit={canEdit} canAddName={canAddName} onSaved={onSaved} />
        </li>
      ))}
    </ul>
  );
}

function ProviderRow({
  store,
  row,
  canEdit,
  canAddName,
  onSaved,
}: {
  store: string;
  row: StoreProvider;
  canEdit: boolean;
  canAddName: boolean;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("maintenanceSystem");
  const { providers, isLoading, refresh } = useUtilityProviders(row.utility, canEdit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `utility-${row.utility}`;

  const groups = useMemo(() => {
    const list = providers.map((p) => ({ value: String(p.id), label: p.name }));
    // A deleted name a store still uses stays readable.
    const current = row.provider;
    if (current && !providers.some((p) => p.id === current.id)) list.unshift({ value: String(current.id), label: current.name });
    return [{ options: list }];
  }, [providers, row.provider]);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await onSaved();
      toast.success(t("common.saved"));
    } catch (err) {
      const field = Object.values(getTicketsFieldErrors(err))[0];
      setError(field ?? (err instanceof MaintenanceTicketsError ? err.message : t("common.saveError")));
    } finally {
      setBusy(false);
    }
  }

  const set = (providerId: number | null) => run(() => maintenanceStoreProfileService.setProvider(store, row.utility, providerId));
  const addAndSet = (name: string) =>
    run(async () => {
      const created = await maintenanceStoreProfileService.createProvider(row.utility, name);
      void refresh();
      await maintenanceStoreProfileService.setProvider(store, row.utility, created.id);
    });

  if (!canEdit) {
    return (
      <>
        <span className="text-sm font-medium">{row.label}</span>
        <span className={row.provider ? "text-sm" : "text-sm text-muted-foreground"}>{row.provider?.name ?? t("storeProfile.notEntered")}</span>
      </>
    );
  }

  return (
    <>
      <Label htmlFor={id} className="flex items-center gap-2">
        {row.label}
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
      </Label>
      <div className="space-y-1">
        <EntityCombobox
          id={id}
          groups={groups}
          value={row.provider ? String(row.provider.id) : null}
          onChange={(v) => void set(v == null ? null : Number(v))}
          placeholder={t("storeProfile.notEntered")}
          searchPlaceholder={t("storeProfile.providerSearch")}
          emptyText={t("payments.noMatches")}
          clearLabel={t("payments.clear")}
          loading={isLoading}
          disabled={busy}
          invalid={Boolean(error)}
          footer={
            canAddName
              ? (query, close) => {
                  const name = tidyName(query);
                  const exists = providers.some((p) => nameKey(p.name) === nameKey(name));
                  return name && !exists ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start"
                      onClick={() => {
                        close();
                        void addAndSet(name);
                      }}
                    >
                      <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                      {t("storeProfile.addNamed", { name })}
                    </Button>
                  ) : (
                    <p className="px-2 py-1 text-xs text-muted-foreground">{t("storeProfile.typeToAdd")}</p>
                  );
                }
              : undefined
          }
        />
        {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
      </div>
    </>
  );
}
