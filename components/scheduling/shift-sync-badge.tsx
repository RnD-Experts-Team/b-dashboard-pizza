"use client";

import { CloudOff, RefreshCw, Building2, CircleDashed } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "./delayed-tooltip";
import { cn } from "@/lib/utils";
import type { ShiftOrigin, ShiftSyncStatus } from "@/types/scheduling.types";

/**
 * Indicators for a shift's sync state and its origin.
 *
 * A `draft`, `pending` or `parked` shift is REAL AND SAVED. It is simply not in
 * Humanity yet, so staff cannot see it. Never hide these shifts and never style
 * them as errors: the manager's work was not lost.
 *
 *   draft    changed since the last publish. Publishing the week sends it.
 *   pending  published, but Humanity was busy; retried on its own (roughly
 *            every 6 hours, up to 4 attempts), so a quiet indicator is enough.
 *   parked   published, but it did not get there. Publishing again retries it.
 */

const SYNC_COPY: Record<
  Exclude<ShiftSyncStatus, "synced">,
  { label: string; title: string; body: string }
> = {
  draft: {
    label: "Not published",
    title: "Saved here, not published yet",
    body: "This change is saved. Staff see it in Humanity after you publish the week (Actions, Publish Week).",
  },
  pending: {
    label: "Syncing",
    title: "Published, not yet in Humanity",
    body: "This shift is published and will not be lost. Humanity was busy, so it is sent again on its own, usually within a few hours. Staff cannot see it until then.",
  },
  parked: {
    label: "Not synced",
    title: "Needs attention: it did not reach Humanity",
    body: "This shift is published here but could not be sent to Humanity. Publish the week again to retry. If it keeps failing, contact whoever runs the scheduling integration.",
  },
};

type Unsynced = Exclude<ShiftSyncStatus, "synced">;

/** Icon per state: amber for "publish to send", sky for "on its way", rose for "did not get there". */
const SYNC_LOOK: Record<Unsynced, { icon: typeof CloudOff; tint: string; badge: string; spin: boolean }> = {
  draft: {
    icon: CircleDashed,
    tint: "text-amber-600 dark:text-amber-400",
    badge: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    spin: false,
  },
  pending: {
    icon: RefreshCw,
    tint: "text-sky-600 dark:text-sky-400",
    badge: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    spin: true,
  },
  parked: {
    icon: CloudOff,
    tint: "text-rose-600 dark:text-rose-400",
    badge: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    spin: false,
  },
};

export function ShiftSyncIndicator({
  syncStatus,
  className,
}: {
  syncStatus: ShiftSyncStatus;
  className?: string;
}) {
  if (syncStatus === "synced") return null;
  const copy = SYNC_COPY[syncStatus];
  const look = SYNC_LOOK[syncStatus];
  const Icon = look.icon;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex items-center", className)}>
          <Icon className={cn("h-2.5 w-2.5", look.tint, look.spin && "animate-spin")} />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-60 text-xs">
        <p className="font-semibold">{copy.title}</p>
        <p className="mt-0.5 opacity-90">{copy.body}</p>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * A fuller badge for surfaces with room for one — the publish summary and the
 * bulk-operation result list rather than a dense grid cell.
 */
export function ShiftSyncBadge({ syncStatus }: { syncStatus: ShiftSyncStatus }) {
  if (syncStatus === "synced") return null;
  const copy = SYNC_COPY[syncStatus];
  const look = SYNC_LOOK[syncStatus];
  const Icon = look.icon;

  return (
    <Badge variant="outline" className={cn("gap-1 text-[10px]", look.badge)}>
      <Icon className="h-2.5 w-2.5" />
      {copy.label}
    </Badge>
  );
}

/**
 * Marks a shift that was last written in Humanity's own app rather than here.
 *
 * Worth surfacing subtly: it explains why an unfamiliar shift appeared, or why a
 * local edit was overwritten. Humanity always wins.
 */
export function ShiftOriginIndicator({
  origin,
  className,
}: {
  origin: ShiftOrigin;
  className?: string;
}) {
  if (origin === "operations") return null;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex items-center", className)}>
          <Building2 className="h-2.5 w-2.5 text-muted-foreground" />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-60 text-xs">
        <p className="font-semibold">Changed in Humanity</p>
        <p className="mt-0.5 opacity-90">
          {origin === "reconciler"
            ? "This shift was reconciled from Humanity, not edited here."
            : "This shift was created or last changed in Humanity's own app."}{" "}
          Humanity is the source of truth for shifts, so its version wins.
        </p>
      </TooltipContent>
    </Tooltip>
  );
}
