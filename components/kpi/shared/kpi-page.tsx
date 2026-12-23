"use client";

import type { ReactNode } from "react";
import { reportAttrs } from "@/lib/report-problem/attributes";
import { cn } from "@/lib/utils";
import { KPI_TONE } from "./kpi-ui";

/**
 * The page's canvas: soft grey behind white cards in light mode, as designed.
 *
 * Two of the app's four layouts have a white page and two a pale one, so the page
 * paints its own grey out to the edges with a very wide shadow. The shell's
 * scroller clips it, and a shadow never adds to what can be scrolled. Dark mode
 * keeps the theme's own background.
 *
 * `@container/kpi`: everything inside lays itself out by the room it really has,
 * because the sidebar can take a third of the screen.
 */
export function KpiPage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-slot="kpi-page"
      className={cn(
        "@container/kpi min-w-0 bg-muted text-sm shadow-[0_0_0_100vmax_var(--muted)] dark:bg-background dark:shadow-[0_0_0_100vmax_var(--background)]",
        KPI_TONE,
        className,
      )}
    >
      {/* The bottom gap keeps the last row clear of the floating Perfect Day button. */}
      <div className="flex min-w-0 flex-col gap-5 pb-24">{children}</div>
    </div>
  );
}

export function KpiPageHeader({ title, description, children }: { title: string; description: ReactNode; children?: ReactNode }) {
  return (
    // A div, not a <header>: the page guide takes the document's first <header> for the topbar.
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4" {...reportAttrs({ target: "header", label: title })}>
      <div className="min-w-0 flex-1 basis-72">
        <h1 className="font-heading text-[26px] leading-tight font-bold tracking-tight">{title}</h1>
        <div className="mt-1 text-sm text-pretty wrap-anywhere text-muted-foreground">{description}</div>
      </div>
      {children && <div className="flex w-full min-w-0 items-center gap-2 @[640px]/kpi:w-auto">{children}</div>}
    </div>
  );
}
