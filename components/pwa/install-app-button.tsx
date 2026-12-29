"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBreaksStore } from "@/lib/store/breaks.store";
import { usePwaInstallStore } from "@/lib/store/pwa-install.store";
import { cn } from "@/lib/utils";
import { InstallStepsDialog } from "./install-steps-dialog";

/**
 * Top bar button that puts the dashboard on the device as an app. Phones and tablets only
 * (a small screen, or a touch screen of any size), and gone once it runs as the app.
 * Android opens the browser's own install window; iPhone and iPad have none a page may
 * open, so they get the steps instead.
 */
export function InstallAppButton() {
  const t = useTranslations("pwa");
  const ready = usePwaInstallStore((s) => s.ready);
  const installed = usePwaInstallStore((s) => s.installed);
  const install = usePwaInstallStore((s) => s.install);
  // A running break shows its clock in the top bar: on a phone there is no room for both.
  const onBreak = useBreaksStore((s) => s.active != null);
  const [stepsOpen, setStepsOpen] = useState(false);

  if (!ready || installed) return null;

  const handleClick = async () => {
    if (!(await install())) setStepsOpen(true);
  };

  return (
    <>
      <Button
        variant="secondary"
        size="icon"
        className={cn("lg:w-auto lg:px-3 lg:pointer-fine:hidden", onBreak && "max-sm:hidden")}
        aria-label={t("download")}
        title={t("download")}
        onClick={() => void handleClick()}
      >
        <Download className="size-[1.2rem]" />
        <span className="hidden lg:inline">{t("download")}</span>
      </Button>
      <InstallStepsDialog open={stepsOpen} onOpenChange={setStepsOpen} />
    </>
  );
}
