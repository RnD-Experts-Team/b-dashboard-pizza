"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useStoreTasks } from "@/lib/hooks/use-store-tasks";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { DebriefForm } from "./debrief-form";

interface LogoutDebriefDialogProps {
  /** The stores (NUMBERS) the debrief can be about. */
  stores: string[];
  onClose: () => void;
  onLogout: () => void;
}

/** A store manager without a recent debrief writes it here; saving it logs them out. */
export function LogoutDebriefDialog({ stores, onClose, onLogout }: LogoutDebriefDialogProps) {
  const t = useTranslations("perfectDay.debrief");
  const user = useAuthStore((s) => s.user);
  const selected = useSelectedStoreStore((s) => s.selectedStore?.storeId);
  const [store, setStore] = useState(selected && stores.includes(selected) ? selected : stores[0]);
  const tasks = useStoreTasks(store);
  const label = (number: string) => {
    const name = user?.stores.find((s) => s.store.id === number)?.store.name;
    return name && name !== number ? `${number} · ${name}` : number;
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("logoutTitle")}</DialogTitle>
          <DialogDescription>{t("logoutHint")}</DialogDescription>
        </DialogHeader>
        {stores.length > 1 ? (
          <Select value={store} onValueChange={setStore}>
            <SelectTrigger aria-label={t("store")} className="h-9 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {stores.map((number) => (
                <SelectItem key={number} value={number} className="text-xs">
                  {label(number)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <p className="text-xs font-medium">{label(store)}</p>
        )}
        <DebriefForm
          key={store}
          store={store}
          tasks={tasks}
          submitLabel={t("saveAndLogout")}
          onSaved={onLogout}
          whenFailed={
            // A server that cannot take the debrief must not keep anyone signed in.
            <button type="button" onClick={onLogout} className="font-medium underline underline-offset-2">
              {t("logoutAnyway")}
            </button>
          }
        />
      </DialogContent>
    </Dialog>
  );
}
