"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { KPI_TONE } from "../shared/kpi-ui";

/** Where there is no room beside the list, the details come up from the bottom. */
export function DetailSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const t = useTranslations("kpi.common");
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className={cn("mx-auto max-h-[88dvh] max-w-3xl gap-0 overflow-hidden rounded-t-2xl bg-card p-0 text-sm data-[state=open]:duration-300", KPI_TONE)}
      >
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">{title}</SheetDescription>
        <div className="flex shrink-0 items-center justify-end px-2 pt-2 pb-1">
          <span aria-hidden className="absolute inset-x-0 mx-auto h-1 w-10 rounded-full bg-border" />
          <SheetClose
            aria-label={t("close")}
            className="grid size-11 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-5" aria-hidden />
          </SheetClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
