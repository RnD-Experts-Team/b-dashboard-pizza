"use client";

import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { SNOOZE_MINUTES } from "@/lib/perfect-day/constants";
import { STATUS_ICON } from "@/lib/perfect-day/icons";
import { cn } from "@/lib/utils";
import type { TaskInstance } from "@/types/perfect-day.types";
import { taskName } from "@/lib/perfect-day/task-name";

/** Where the toast is drawn: over the Screens video (always dark), or over a dashboard page (follows the theme). */
export type AlertSurface = "overlay" | "page";

interface AlertToastProps {
  lead: TaskInstance;
  late: boolean;
  /** How many more tasks ring behind the lead. */
  extra: number;
  surface: AlertSurface;
  onDoIt: () => void;
  onSnooze: () => void;
}

/** Soft V1-style washes (rose once late, amber while due); the Screens toast is forced dark, so it takes the dark side. */
const PAGE_TONE = {
  late: {
    frame: "border-rose-500/30 from-rose-50 via-card to-card dark:border-rose-400/25 dark:from-rose-950/50 dark:via-card dark:to-card",
    tile: "bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400",
  },
  due: {
    frame: "border-amber-500/30 from-amber-50 via-card to-card dark:border-amber-400/25 dark:from-amber-950/40 dark:via-card dark:to-card",
    tile: "bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400",
  },
} as const;

/**
 * The due / late toast: what rings, and the two ways out (Do it, Snooze).
 * One component for the Screens view and the dashboard-wide alert.
 */
export function AlertToast({ lead, late, extra, surface, onDoIt, onSnooze }: AlertToastProps) {
  const t = useTranslations("perfectDay");
  const Icon = STATUS_ICON[late ? "late" : "due"];
  const tone = PAGE_TONE[late ? "late" : "due"];
  const onPage = surface === "page";
  const toast = (
    <div
      role="alert"
      className={cn(
        "pointer-events-auto flex max-w-full items-center gap-3 rounded-xl border px-3 py-2 backdrop-blur-md",
        "bg-linear-to-br text-foreground",
        tone.frame,
        onPage ? "shadow-lg shadow-black/10 dark:shadow-black/40" : "bg-neutral-900/95 shadow-xl shadow-black/40",
        "animate-in fade-in-0 slide-in-from-top-2 duration-300 motion-reduce:animate-none",
      )}
    >
      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg", tone.tile)}>
        <Icon className="size-3.5" aria-hidden="true" />
      </span>
      <p className="min-w-0 text-xs">
        <span className="font-semibold">{t(late ? "toast.late" : "toast.due", { name: taskName(lead) })}</span>
        {extra > 0 && <span className="ms-1 text-muted-foreground">{t("toast.more", { count: extra })}</span>}
      </p>
      <div className="flex shrink-0 gap-1.5">
        <Button type="button" size="sm" className="h-7 px-2.5 text-xs" onClick={onDoIt}>
          {t("toast.doIt")}
        </Button>
        <Button type="button" size="sm" variant={onPage ? "outline" : "secondary"} className="h-7 px-2.5 text-xs" onClick={onSnooze}>
          {t("toast.snooze", { minutes: SNOOZE_MINUTES })}
        </Button>
      </div>
    </div>
  );
  // `dark:` reaches only what sits inside a `.dark` element, so the Screens toast is wrapped rather than marked itself.
  return onPage ? toast : <div className="dark max-w-full">{toast}</div>;
}

/** Above the page, below dialogs opened over it. */
const Z_EDGE = 10_019;

/** The steady edge around the whole screen while a task is late (no motion, so nothing to reduce). */
export function LateEdge({ surface }: { surface: AlertSurface }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      aria-hidden="true"
      style={{ zIndex: Z_EDGE }}
      className={cn(
        "pointer-events-none fixed inset-0",
        surface === "page" ? "border-2 border-rose-500/70 shadow-[inset_0_0_24px_rgba(244,63,94,0.18)] dark:border-rose-400/60" : "border-[3px] border-rose-500/85 shadow-[inset_0_0_32px_rgba(244,63,94,0.25)]",
      )}
    />,
    document.body,
  );
}
