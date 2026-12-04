"use client";

import { useTranslations } from "next-intl";
import { AppWindow, ImageIcon, ShieldQuestion, Webcam, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/screen-usage/format";
import { FLAG_KEYS, type FlagKey, type FlagTimes } from "@/lib/screen-usage/witness";

/**
 * The manager-side flags of the monitoring report (docs/SCREEN-PROJECT.md §17):
 * camera not verified, tab hidden while present, virtual camera, face not
 * moving. Things to look into, each with how long it lasted.
 *
 * Red = presence that is in doubt (a photo, a camera that could not be checked);
 * amber = worth a look (a virtual camera, another tab in front).
 */
const FLAG_LOOK: Record<FlagKey, { icon: LucideIcon; tone: string }> = {
  unverified: { icon: ShieldQuestion, tone: "bg-red-500/10 text-red-700 dark:text-red-400" },
  tabHidden: { icon: AppWindow, tone: "bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  virtualCam: { icon: Webcam, tone: "bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  staticFace: { icon: ImageIcon, tone: "bg-red-500/10 text-red-700 dark:text-red-400" },
};

/**
 * One chip per flag that happened, with its duration; "—" when none did.
 * `compact` (table cells) shows icon + time, the name in the tooltip and for screen readers.
 */
export function UsageFlags({ flags, compact = false, className }: { flags: FlagTimes; compact?: boolean; className?: string }) {
  const t = useTranslations("screenMonitoring.flags");
  const raised = FLAG_KEYS.filter((key) => flags[key] > 0);
  if (raised.length === 0) return <span className="text-muted-foreground">—</span>;

  return (
    <ul className={cn("flex gap-1", compact ? "flex-nowrap justify-end" : "flex-wrap", className)}>
      {raised.map((key) => {
        const { icon: Icon, tone } = FLAG_LOOK[key];
        const label = t(key);
        return (
          <li
            key={key}
            title={compact ? `${label}: ${formatDuration(flags[key])}` : undefined}
            className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums", tone)}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className={cn(compact && "sr-only")}>{label}</span>
            {formatDuration(flags[key])}
          </li>
        );
      })}
    </ul>
  );
}
