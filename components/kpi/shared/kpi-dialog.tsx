"use client";

import type { ReactNode } from "react";
import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { KPI_TONE } from "./kpi-ui";

/**
 * A dialog whose title and buttons stay put while only the middle scrolls, so
 * nothing ever runs off a small screen and Send is always in reach.
 */
export function KpiDialogContent({
  title,
  description,
  footer,
  children,
  locked = false,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  footer: ReactNode;
  children?: ReactNode;
  /** There is something to lose: a click outside or Esc doesn't close it. */
  locked?: boolean;
  className?: string;
}) {
  return (
    <DialogContent
      showCloseButton={false}
      onInteractOutside={(event) => locked && event.preventDefault()}
      onEscapeKeyDown={(event) => locked && event.preventDefault()}
      className={cn("flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-xl bg-card p-0 text-sm sm:max-w-[560px]", KPI_TONE, className)}
    >
      <div className="shrink-0 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
        <DialogTitle className="text-xl leading-tight font-semibold wrap-anywhere">{title}</DialogTitle>
        <DialogDescription className={cn("mt-1 text-sm text-muted-foreground", !description && "sr-only")}>{description ?? title}</DialogDescription>
      </div>
      {children && <div className="flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto overscroll-contain px-5 py-2 sm:px-6">{children}</div>}
      <div className="flex shrink-0 flex-col gap-3 border-t px-5 py-4 sm:px-6">{footer}</div>
    </DialogContent>
  );
}
