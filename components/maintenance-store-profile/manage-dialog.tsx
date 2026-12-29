"use client";

import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EquipmentTypesTab } from "./equipment-types-tab";
import { UtilitiesManager } from "./utilities-manager";

/** The lists every store's profile is filled in from. `onChanged` runs after each saved change. */
export function ManageDialog({ open, onOpenChange, onChanged }: { open: boolean; onOpenChange: (open: boolean) => void; onChanged: () => void }) {
  const t = useTranslations("maintenanceSystem.storeProfile");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-2xl flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t("manageTitle")}</DialogTitle>
          <DialogDescription>{t("manageHelp")}</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="utilities" className="flex min-h-0 flex-1 flex-col">
          <TabsList className="grid h-auto w-full shrink-0 grid-cols-2">
            <TabsTrigger value="utilities">{t("tabs.utilities")}</TabsTrigger>
            <TabsTrigger value="types">{t("equipmentTypes")}</TabsTrigger>
          </TabsList>
          <div className="mt-4 min-h-0 flex-1 overflow-y-auto pe-1">
            <TabsContent value="utilities" className="mt-0">
              <UtilitiesManager onChanged={onChanged} />
            </TabsContent>
            <TabsContent value="types" className="mt-0">
              <EquipmentTypesTab onChanged={onChanged} />
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
