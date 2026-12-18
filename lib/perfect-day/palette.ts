import { CATEGORIES, type CategoryKey } from "@/components/dashboard-v1/category";
import type { DisplayStatus, TaskCategory } from "@/types/perfect-day.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The one colour map of Perfect Day, in the Dashboard V1 style.             */
/*                                                                            */
/*  AREA = identity: every task area borrows a Dashboard V1 category, so its  */
/*  icon tile, chips and section frames wear that category's colours.         */
/*  Recolouring an area is editing one line of AREA_CATEGORY.                 */
/*                                                                            */
/*  STATUS = state: soft V1-style tints and washes (never solid slabs) for    */
/*  frames, bands, tags, bars and text. Recolouring a status is editing one   */
/*  object of TONES. Plain Tailwind class strings so they tree-shake.         */
/* ────────────────────────────────────────────────────────────────────────── */

export const AREA_CATEGORY: Record<TaskCategory, CategoryKey> = {
  cash: "finance",
  people: "people",
  scheduling: "people",
  store: "operations",
  inventory: "menu",
  ordering: "menu",
  cleaning: "quality",
  reporting: "sales",
};

export interface AreaColors {
  /** Tinted icon tile: background + glyph colour. */
  tile: string;
  /** Text / icon accent. */
  text: string;
  /** Header label colour. */
  headerText: string;
  /** Soft gradient wash for a frame of this area. */
  wash: string;
  /** Full tinted border for a frame of this area. */
  frame: string;
}

export function areaColors(area: TaskCategory): AreaColors {
  const category = CATEGORIES[AREA_CATEGORY[area]];
  return {
    tile: `${category.iconBg} ${category.text}`,
    text: category.text,
    headerText: category.headerText,
    wash: category.gradient,
    frame: category.cardBorder ?? "border border-border",
  };
}

/** The states Perfect Day colours: late, due, coming next, waiting for an OK, done, and the quiet rest. */
export type Tone = "late" | "due" | "next" | "approve" | "done" | "quiet";

export interface ToneToken {
  /** Text / icon accent. */
  text: string;
  /** Header label colour (one step stronger). */
  headerText: string;
  /** Tinted background of an icon tile, count pill or tag. */
  tint: string;
  /** A tag: tint + text. */
  tag: string;
  /** Full tinted border of a frame. */
  frame: string;
  /** Thin start-side accent of a frame (logical, RTL-safe). */
  accent: string;
  /** Soft gradient wash for a frame or a header (paints over `bg-card`). */
  wash: string;
  /** The thin band on top of a header: a soft gradient, never a solid slab. */
  band: string;
  /** A bar segment, a dot or a mark. */
  fill: string;
}

export const TONES: Record<Tone, ToneToken> = {
  late: {
    text: "text-rose-600 dark:text-rose-400",
    headerText: "text-rose-700 dark:text-rose-300",
    tint: "bg-rose-500/15 dark:bg-rose-500/20",
    tag: "bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400",
    frame: "border-rose-500/25 dark:border-rose-400/15",
    accent: "border-s-rose-500",
    wash: "bg-linear-to-br from-rose-50/80 via-rose-50/30 to-transparent dark:from-rose-950/30 dark:via-rose-950/10 dark:to-transparent",
    band: "bg-linear-to-r from-rose-500/85 to-rose-500/25 dark:from-rose-400/80 dark:to-rose-400/20",
    fill: "bg-rose-500/85 dark:bg-rose-400/80",
  },
  due: {
    text: "text-amber-600 dark:text-amber-400",
    headerText: "text-amber-700 dark:text-amber-300",
    tint: "bg-amber-500/15 dark:bg-amber-500/20",
    tag: "bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400",
    frame: "border-amber-500/25 dark:border-amber-400/15",
    accent: "border-s-amber-500",
    wash: "bg-linear-to-br from-amber-50/80 via-amber-50/30 to-transparent dark:from-amber-950/30 dark:via-amber-950/10 dark:to-transparent",
    band: "bg-linear-to-r from-amber-500/85 to-amber-500/25 dark:from-amber-400/80 dark:to-amber-400/20",
    fill: "bg-amber-500/85 dark:bg-amber-400/80",
  },
  next: {
    text: "text-sky-600 dark:text-sky-400",
    headerText: "text-sky-700 dark:text-sky-300",
    tint: "bg-sky-500/15 dark:bg-sky-500/20",
    tag: "bg-sky-500/15 text-sky-600 dark:bg-sky-500/20 dark:text-sky-400",
    frame: "border-sky-500/25 dark:border-sky-400/15",
    accent: "border-s-sky-500",
    wash: "bg-linear-to-br from-sky-50/80 via-sky-50/30 to-transparent dark:from-sky-950/30 dark:via-sky-950/10 dark:to-transparent",
    band: "bg-linear-to-r from-sky-500/85 to-sky-500/25 dark:from-sky-400/80 dark:to-sky-400/20",
    fill: "bg-sky-500/85 dark:bg-sky-400/80",
  },
  approve: {
    text: "text-violet-600 dark:text-violet-400",
    headerText: "text-violet-700 dark:text-violet-300",
    tint: "bg-violet-500/15 dark:bg-violet-500/20",
    tag: "bg-violet-500/15 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400",
    frame: "border-violet-500/25 dark:border-violet-400/15",
    accent: "border-s-violet-500",
    wash: "bg-linear-to-br from-violet-50/80 via-violet-50/30 to-transparent dark:from-violet-950/30 dark:via-violet-950/10 dark:to-transparent",
    band: "bg-linear-to-r from-violet-500/85 to-violet-500/25 dark:from-violet-400/80 dark:to-violet-400/20",
    fill: "bg-violet-500/85 dark:bg-violet-400/80",
  },
  done: {
    text: "text-emerald-600 dark:text-emerald-400",
    headerText: "text-emerald-700 dark:text-emerald-300",
    tint: "bg-emerald-500/15 dark:bg-emerald-500/20",
    tag: "bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400",
    frame: "border-emerald-500/25 dark:border-emerald-400/15",
    accent: "border-s-emerald-500",
    wash: "bg-linear-to-br from-emerald-50/80 via-emerald-50/30 to-transparent dark:from-emerald-950/30 dark:via-emerald-950/10 dark:to-transparent",
    band: "bg-linear-to-r from-emerald-500/85 to-emerald-500/25 dark:from-emerald-400/80 dark:to-emerald-400/20",
    fill: "bg-emerald-500/85 dark:bg-emerald-400/80",
  },
  quiet: {
    text: "text-muted-foreground",
    headerText: "text-foreground",
    tint: "bg-muted",
    tag: "bg-muted text-muted-foreground",
    frame: "border-border",
    accent: "border-s-border",
    wash: "",
    band: "bg-border",
    fill: "bg-muted-foreground/40",
  },
};

/** A softer rose for "overdue, not missed yet": lighter than a missed mark, same family. */
export const OVERDUE_FILL = "bg-rose-300 dark:bg-rose-500/45";
/** A hollow rose ring: a mark that is still overdue. */
export const OVERDUE_RING = "border-[1.5px] border-rose-500 dark:border-rose-400";

/** Which tone a status wears. Soon is the "next" tone; done late is decided by the caller (it knows `was_late`). */
export const STATUS_TONE: Record<DisplayStatus, Tone> = {
  upcoming: "quiet",
  open: "quiet",
  soon: "next",
  due: "due",
  late: "late",
  done: "done",
  skipped: "quiet",
  missed: "late",
  cancelled: "quiet",
  waiting_approval: "approve",
  rejected: "quiet",
};

export const toneOf = (status: DisplayStatus): ToneToken => TONES[STATUS_TONE[status]];
