"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/use-auth";
import { maintenanceStoreProfileService as service, useUtilities } from "@/lib/hooks/use-maintenance-store-profile";
import { nameKey } from "@/lib/maintenance/names";
import { NameForm, NameRow } from "./manage-row";
import { ListSkeleton, LoadError } from "./states";

/** Manage → Utilities: what every store is supplied with, and the companies to pick from. */
export function UtilitiesManager({ onChanged }: { onChanged: () => void }) {
  const t = useTranslations("maintenanceSystem.storeProfile");
  const { canAccessRoute } = useAuth();
  const can = (method: string, path: string) => canAccessRoute({ service: "Maintenance", method, path });
  const { utilities, isLoading, error, refresh } = useUtilities();
  /** A utility's code, "new" for a utility, or nothing. */
  const [adding, setAdding] = useState<{ companyOf: string } | "utility" | null>(null);

  const after = async (work: Promise<unknown>) => {
    await work;
    await refresh();
    onChanged();
  };
  const utilityTaken = (code: string | null) => (name: string) =>
    utilities.some((u) => u.utility !== code && nameKey(u.label) === nameKey(name)) ? t("utilityTaken") : null;

  if (isLoading) return <ListSkeleton />;

  return (
    <div className="space-y-5">
      {error && <LoadError message={error.message} onRetry={() => void refresh()} />}

      {adding === "utility" ? (
        <NameForm
          label={t("utilityName")}
          takenBy={utilityTaken(null)}
          onSave={(name) => after(service.createUtility(name))}
          onClose={() => setAdding(null)}
        />
      ) : (
        can("POST", "/utilities") && (
          <Button size="sm" onClick={() => setAdding("utility")}>
            <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t("addUtility")}
          </Button>
        )
      )}

      {utilities.map(({ utility, label, providers }) => {
        const companyTaken = (id: number | null) => (name: string) =>
          providers.some((p) => p.id !== id && nameKey(p.name) === nameKey(name)) ? t("companyTaken") : null;
        return (
          <section key={utility} className="space-y-1">
            <div className="border-b pb-1">
              <NameRow
                name={label}
                label={t("utilityName")}
                takenBy={utilityTaken(utility)}
                onRename={can("PATCH", "/utilities/placeholder") ? (name) => after(service.renameUtility(utility, name)) : undefined}
                remove={
                  can("DELETE", "/utilities/placeholder")
                    ? { body: t("deleteUtilityBody"), run: () => after(service.deleteUtility(utility)) }
                    : undefined
                }
              >
                <h3 className="text-sm font-semibold">{label}</h3>
              </NameRow>
            </div>
            {providers.length > 0 && (
              <ul className="divide-y">
                {providers.map((p) => (
                  <li key={p.id} className="py-1">
                    <NameRow
                      name={p.name}
                      label={t("companyName")}
                      takenBy={companyTaken(p.id)}
                      onRename={can("PATCH", "/utility-providers/placeholder") ? (name) => after(service.renameProvider(p.id, name)) : undefined}
                      remove={
                        can("DELETE", "/utility-providers/placeholder")
                          ? { body: t("deleteCompanyBody", { count: p.storesCount }), run: () => after(service.deleteProvider(p.id)) }
                          : undefined
                      }
                    >
                      <p className="text-sm">
                        {p.name}
                        <span className="ms-2 text-xs text-muted-foreground">{t("usedByStores", { count: p.storesCount })}</span>
                      </p>
                    </NameRow>
                  </li>
                ))}
              </ul>
            )}
            {typeof adding === "object" && adding?.companyOf === utility ? (
              <NameForm
                label={t("companyName")}
                takenBy={companyTaken(null)}
                onSave={(name) => after(service.createProvider(utility, name))}
                onClose={() => setAdding(null)}
              />
            ) : (
              can("POST", "/utility-providers") && (
                <Button variant="ghost" size="sm" className="-ms-3" onClick={() => setAdding({ companyOf: utility })}>
                  <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                  {t("addCompany")}
                </Button>
              )
            )}
          </section>
        );
      })}
    </div>
  );
}
