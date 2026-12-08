"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The deep-dive numbers (camera and mic breakdowns, station checks, blocked time,
 * flags, the control log), folded away so the page leads with present and talking.
 */
export function MoreDetails({ children, className }: { children: ReactNode; className?: string }) {
  const t = useTranslations("screenMonitoring.more");
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("space-y-6", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-3 rounded-xl border bg-card px-5 py-3 text-start shadow-sm hover:bg-muted/30"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{t(open ? "hide" : "show")}</span>
          <span className="block truncate text-xs text-muted-foreground">{t("hint")}</span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && children}
    </div>
  );
}

/** A small "All columns / Fewer columns" switch for a table's header. */
export function ColumnsToggle({ all, onChange }: { all: boolean; onChange: (all: boolean) => void }) {
  const t = useTranslations("screenMonitoring.more");
  return (
    <button
      type="button"
      onClick={() => onChange(!all)}
      aria-pressed={all}
      className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {t(all ? "fewerColumns" : "allColumns")}
      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", all && "rotate-180")} aria-hidden="true" />
    </button>
  );
}
