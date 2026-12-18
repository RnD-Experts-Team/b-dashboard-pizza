"use client";

import { CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import type { AreaReason, AreaStory } from "@/lib/perfect-day/day-story";
import { CATEGORY_ICON } from "@/lib/perfect-day/icons";
import { cn } from "@/lib/utils";
import type { TaskCategory } from "@/types/perfect-day.types";
import { AreaTile } from "../area-tile";
import { SegmentBar } from "./day-bar";
import type { OverviewState } from "./right-now";
import { useAreaName } from "./use-area-name";
import { TONES } from "@/lib/perfect-day/palette";

/** The reason's colour (lib/perfect-day/palette.ts): rose late, amber due, emerald done; the rest stays grey. The area itself wears its tile. */
const REASON_TONE: Record<AreaReason["kind"], string> = {
  late: TONES.late.text,
  due: TONES.due.text,
  stopped: "text-muted-foreground",
  approve: "text-muted-foreground",
  from: "text-muted-foreground",
  done: TONES.done.text,
};
/** The skeleton draws this many rows. */
const SKELETON_ROWS = 5;

interface AreaRowProps {
  area: AreaStory;
  active: boolean;
  onToggle: () => void;
}

function AreaRow({ area, active, onToggle }: AreaRowProps) {
  const t = useTranslations("perfectDay.overview.reason");
  const areaName = useAreaName();
  const Icon = CATEGORY_ICON[area.category];
  const { reason } = area;

  const reasonText = (): string => {
    if (reason.kind === "late") return reason.due > 0 ? t("lateDue", { late: reason.late, due: reason.due }) : t("late", { late: reason.late });
    if (reason.kind === "due") return t("due", { due: reason.due });
    if (reason.kind === "stopped") return t("stopped", { count: reason.count });
    if (reason.kind === "approve") return t("approve", { count: reason.count });
    if (reason.kind === "from") return reason.time ? t("from", { time: reason.time }) : "";
    return t("done");
  };

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        "grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-t border-border/50 px-1.5 py-1.5 text-start text-xs first:border-t-0",
        "rounded-md transition-colors hover:bg-muted/50",
        active && "bg-muted hover:bg-muted",
      )}
    >
      <AreaTile area={area.category} icon={Icon} size="xs" />
      <span className={cn("min-w-0 truncate", reason.kind === "late" || reason.kind === "due" ? "font-semibold" : "text-muted-foreground")}>
        {areaName(area.category)}
      </span>
      <span className={cn("flex items-center gap-1 text-[11px] whitespace-nowrap", REASON_TONE[reason.kind])}>
        {reason.kind === "done" && <CircleCheck className="size-3" aria-hidden="true" />}
        {reasonText()}
      </span>
      <SegmentBar counts={area.counts} thin className="col-start-2" />
      <span className="text-end text-[10.5px] leading-none tabular-nums text-muted-foreground">
        {area.done}/{area.total}
      </span>
    </button>
  );
}

/** The same rows as grey blocks: the shape stays while the data comes. */
export function AreasSkeleton() {
  return (
    <div aria-hidden="true" className="px-3.5 py-1.5">
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <div key={index} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 border-t border-border/50 px-1.5 py-2 first:border-t-0">
          <Skeleton className="size-3.5" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-12" />
          <Skeleton className="col-span-2 col-start-2 h-1 w-full rounded-full" />
        </div>
      ))}
    </div>
  );
}

interface AreasListProps {
  areas: AreaStory[];
  state: OverviewState;
  /** The area the list is filtered to. */
  area: TaskCategory | null;
  onAreaChange: (area: TaskCategory | null) => void;
}

/** Areas: one row per category, the furthest behind first; a click filters the list, a second click clears it. */
export function AreasList({ areas, state, area, onAreaChange }: AreasListProps) {
  const t = useTranslations("perfectDay.overview.areasCard");
  return (
    <section aria-label={t("title")}>
      <div className="flex items-center gap-2 px-3.5 pt-2.5">
        <h3 className="font-heading text-[13px] font-semibold">{t("title")}</h3>
        <span className="ms-auto text-[11px] text-muted-foreground">{t("hint")}</span>
      </div>
      {state === "loading" && <AreasSkeleton />}
      {state === "ready" && areas.length === 0 && <p className="px-3.5 py-4 text-center text-xs text-muted-foreground">{t("empty")}</p>}
      {state === "ready" && areas.length > 0 && (
        <div className="px-3.5 py-1.5">
          {areas.map((row) => (
            <AreaRow key={row.category} area={row} active={area === row.category} onToggle={() => onAreaChange(area === row.category ? null : row.category)} />
          ))}
        </div>
      )}
    </section>
  );
}
