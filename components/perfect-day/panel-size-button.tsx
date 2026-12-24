"use client";

import { Maximize2, Minimize2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useTaskPanelSizeStore } from "@/lib/store/task-panel-size.store";

/** Makes the tasks panel bigger, or puts it back. Nothing typed is lost: the panel only changes size. */
export function PanelSizeButton({ className }: { className?: string }) {
  const t = useTranslations("perfectDay.panel");
  const big = useTaskPanelSizeStore((s) => s.big);
  const toggleBig = useTaskPanelSizeStore((s) => s.toggleBig);
  const Icon = big ? Minimize2 : Maximize2;
  return (
    <Button type="button" variant="ghost" size="sm" aria-pressed={big} className={className} onClick={toggleBig}>
      <Icon className="size-3.5" aria-hidden="true" />
      {big ? t("smaller") : t("bigger")}
    </Button>
  );
}
