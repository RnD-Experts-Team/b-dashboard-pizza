import { Archive, CheckCircle2, FilePen, type LucideIcon } from "lucide-react";
import type { CourseStatus } from "@/types/courses.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Course status presentation. The server owns the rules                     */
/*  (`allowed_transitions`); this file only decides how a status LOOKS and    */
/*  which words its button gets. No React.                                    */
/*                                                                            */
/*  Low on colour on purpose (the Cleaning / Maintenance recipe): only        */
/*  "published" carries a hue, the waiting and finished-with states are       */
/*  neutral, and the icon plus the word do the telling apart.                 */
/* ────────────────────────────────────────────────────────────────────────── */

export interface CourseStatusVisual {
  icon: LucideIcon;
  badge: string;
  dot: string;
}

export const COURSE_STATUS_VISUALS: Record<CourseStatus, CourseStatusVisual> = {
  draft: {
    icon: FilePen,
    badge: "border-dashed border-border bg-muted/40 text-muted-foreground",
    dot: "bg-muted-foreground/60",
  },
  published: {
    icon: CheckCircle2,
    badge:
      "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  archived: {
    icon: Archive,
    badge: "border-border bg-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  },
};

export function courseStatusVisual(status: string): CourseStatusVisual {
  return COURSE_STATUS_VISUALS[status as CourseStatus] ?? COURSE_STATUS_VISUALS.draft;
}

export function isCourseStatus(value: string): value is CourseStatus {
  return value in COURSE_STATUS_VISUALS;
}

/** The three buttons a status change can be. */
export type CourseTransitionAction = "publish" | "archive" | "restore";

/**
 * `allowed_transitions` lists TARGET statuses. The button's meaning depends on
 * where the course is coming from: published from a draft is "publish",
 * published from an archive is "restore". `null` for a target the API does not
 * accept in an update (it never sends one; this keeps the type honest).
 */
export function transitionAction(
  from: CourseStatus,
  to: CourseStatus,
): CourseTransitionAction | null {
  if (to === "archived") return "archive";
  if (to === "published") return from === "archived" ? "restore" : "publish";
  return null;
}
