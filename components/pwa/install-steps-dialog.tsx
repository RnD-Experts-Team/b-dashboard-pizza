"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { CircleCheck, EllipsisVertical, Share, SquarePlus, type LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { installPlatform, type InstallPlatform } from "@/lib/pwa/platform";

const STEPS: Record<InstallPlatform, ReadonlyArray<{ key: "open" | "choose" | "confirm"; icon: LucideIcon }>> = {
  ios: [
    { key: "open", icon: Share },
    { key: "choose", icon: SquarePlus },
    { key: "confirm", icon: CircleCheck },
  ],
  other: [
    { key: "open", icon: EllipsisVertical },
    { key: "choose", icon: SquarePlus },
    { key: "confirm", icon: CircleCheck },
  ],
};

function Steps() {
  const t = useTranslations("pwa.steps");
  // Only ever drawn after a click, so the browser is always there to ask.
  const platform = installPlatform();
  return (
    <>
      <ol className="divide-y rounded-lg border">
        {STEPS[platform].map(({ key, icon: Icon }, index) => (
          <li key={key} className="flex items-center gap-3 p-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 text-sm">
              <span className="font-medium tabular-nums">{index + 1}. </span>
              {t(`${platform}.${key}`)}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">{t(`${platform}.missing`)}</p>
    </>
  );
}

interface InstallStepsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** How to add the app by hand, where the browser gives the page no install window to open. */
export function InstallStepsDialog({ open, onOpenChange }: InstallStepsDialogProps) {
  const t = useTranslations("pwa");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader className="items-center sm:items-start">
          <Image src="/icons/icon-192.png" alt="" width={56} height={56} className="size-14 rounded-xl border" />
          <DialogTitle className="pt-1">{t("title")}</DialogTitle>
          <DialogDescription>{t("subtitle")}</DialogDescription>
        </DialogHeader>
        <Steps />
      </DialogContent>
    </Dialog>
  );
}
