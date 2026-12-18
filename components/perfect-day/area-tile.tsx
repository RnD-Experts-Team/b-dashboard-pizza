import type { LucideIcon } from "lucide-react";
import { areaColors } from "@/lib/perfect-day/palette";
import { cn } from "@/lib/utils";
import type { TaskCategory } from "@/types/perfect-day.types";

/** Tile sizes: a list row, a chip or area line, an opened task's header. */
const SIZE = {
  xs: { box: "size-5 rounded-md", glyph: "size-3" },
  sm: { box: "size-6 rounded-md", glyph: "size-3.5" },
  md: { box: "size-7 rounded-lg", glyph: "size-3.5" },
  lg: { box: "size-10 rounded-xl", glyph: "size-5" },
} as const;

export type AreaTileSize = keyof typeof SIZE;

interface AreaTileProps {
  area: TaskCategory;
  /** The task's own icon (set in setup) or the area's. */
  icon: LucideIcon;
  size?: AreaTileSize;
  className?: string;
}

/** A task area's icon in a tinted tile of its Dashboard V1 category colour (lib/perfect-day/palette.ts). */
export function AreaTile({ area, icon: Icon, size = "sm", className }: AreaTileProps) {
  return (
    <span data-slot="area-tile" aria-hidden="true" className={cn("flex shrink-0 items-center justify-center", SIZE[size].box, areaColors(area).tile, className)}>
      <Icon className={SIZE[size].glyph} />
    </span>
  );
}
