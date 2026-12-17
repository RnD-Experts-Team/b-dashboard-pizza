"use client";

import Link from "next/link";
import { Archive, Eye, MoreHorizontal, Pencil, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Course } from "@/types/courses.types";

/** Can this course be archived right now? Only what the server says it allows. */
export function canArchive(course: Course): boolean {
  return course.is_editable && course.allowed_transitions.includes("archived");
}

interface CourseRowActionsProps {
  course: Course;
  /** The course page. */
  detailsHref: string;
  /** The course's Assign page. The item shows only for a published course. */
  assignHref?: string;
  /** Opens the Edit details popup right here (no page change). */
  onEdit: (course: Course) => void;
  onArchive: (course: Course) => void;
  className?: string;
}

/**
 * One three-dots button per course with Details · Edit · Assign · Archive in its menu
 * (Assign only for a published course).
 * Courses are never erased by the server — "delete" is Archive (hidden from
 * learners, progress kept, restorable), so that is what the item says and does.
 * An archived course has no Edit or Archive (`is_editable` / `allowed_transitions`),
 * only Details.
 */
export function CourseRowActions({ course, detailsHref, assignHref, onEdit, onArchive, className }: CourseRowActionsProps) {
  const t = useTranslations("courses.manage.list");
  return (
    <div className={cn("flex items-center justify-end", className)} data-slot="course-row-actions">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground"
            aria-label={t("actions")}
            title={t("actions")}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem asChild>
            <Link href={detailsHref}>
              <Eye className="h-4 w-4" />
              {t("actionDetails")}
            </Link>
          </DropdownMenuItem>
          {course.is_editable && (
            <DropdownMenuItem onSelect={() => onEdit(course)}>
              <Pencil className="h-4 w-4" />
              {t("actionEdit")}
            </DropdownMenuItem>
          )}
          {assignHref && course.status === "published" && (
            <DropdownMenuItem asChild>
              <Link href={assignHref}>
                <UserPlus className="h-4 w-4" />
                {t("actionAssign")}
              </Link>
            </DropdownMenuItem>
          )}
          {canArchive(course) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => onArchive(course)}>
                <Archive className="h-4 w-4" />
                {t("actionArchive")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
