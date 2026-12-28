"use client";

import { useState } from "react";
import { GraduationCap } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { COURSE_LINK_LABEL, courseActionUrl } from "@/lib/announcements/course-link";
import { useLibraryEntry } from "@/lib/hooks/use-library-entry";
import { usePublicCourses } from "@/lib/hooks/use-public-courses";
import { CoursePickerDialog, type PickedCourse } from "./course-picker-dialog";

export interface CourseLinkFieldProps {
  /** The course the post's button opens (read from its address), or null when it is not a course link. */
  courseId: number | null;
  /** Sets (or, with empty strings, clears) the post's button. */
  onChange: (patch: { actionLabel: string; actionUrl: string }) => void;
  disabled?: boolean;
}

/**
 * Link a public course to the post. There is nothing new on the server for it:
 * the post's button carries the link (`Open course` → `/dashboard/courses/{id}`).
 * With a course linked this shows it (with Change and Remove) and the caller
 * hides the free label and address fields; without one it offers "Link a
 * course" — unless the server has no course library at all.
 *
 * Whether a post is linked is read from its button address alone (the caller
 * passes `courseId`), so a post made earlier (or by Courses itself) that
 * points at a course shows as linked too. The title is not stored: it is what
 * was just picked, else it is looked up in the library, else "Course #7".
 */
export function CourseLinkField({ courseId, onChange, disabled = false }: CourseLinkFieldProps) {
  const t = useTranslations("announcements.composer.course");
  const support = usePublicCourses();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<PickedCourse | null>(null);

  const pick = (course: PickedCourse) => {
    setPicked(course);
    onChange({ actionLabel: COURSE_LINK_LABEL, actionUrl: courseActionUrl(course.id) });
    setOpen(false);
  };
  const remove = () => {
    setPicked(null);
    onChange({ actionLabel: "", actionUrl: "" });
  };

  // No library on this server: nothing to pick from, and a post can't be newly linked.
  const canPick = support !== "no";

  if (courseId === null && !canPick) return null;

  return (
    <div className="min-w-0 space-y-2" data-slot="course-link-field">
      {courseId === null ? (
        <>
          <Button
            type="button"
            variant="outline"
            className="w-full gap-2 border-dashed sm:w-auto"
            disabled={disabled}
            onClick={() => setOpen(true)}
          >
            <GraduationCap className="size-4" aria-hidden />
            {t("link")}
          </Button>
          <p className="text-xs text-muted-foreground">{t("hint")}</p>
        </>
      ) : (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-muted/30 p-2.5 sm:p-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-background text-muted-foreground">
            <GraduationCap className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 basis-40">
            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t("linkedLabel")}
            </p>
            <div className="truncate text-sm font-medium" dir="auto">
              <LinkedTitle courseId={courseId} picked={picked} fallback={t("fallbackTitle", { id: courseId })} />
            </div>
            <p className="truncate text-xs text-muted-foreground" dir="ltr">
              {courseActionUrl(courseId)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {canPick && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => setOpen(true)}
              >
                {t("change")}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={disabled}
              onClick={remove}
            >
              {t("remove")}
            </Button>
          </div>
        </div>
      )}

      {open && (
        <CoursePickerDialog open={open} onOpenChange={setOpen} currentId={courseId} onPick={pick} />
      )}
    </div>
  );
}

/** The title just picked, or (for a course linked earlier) the library's. */
function LinkedTitle({
  courseId,
  picked,
  fallback,
}: {
  courseId: number;
  picked: PickedCourse | null;
  fallback: string;
}) {
  if (picked && picked.id === courseId) return <>{picked.title}</>;
  return <LookedUpTitle courseId={courseId} fallback={fallback} />;
}

function LookedUpTitle({ courseId, fallback }: { courseId: number; fallback: string }) {
  const { loading, item } = useLibraryEntry(courseId);
  if (loading) return <Skeleton className="inline-block h-4 w-40 align-middle" />;
  return <>{item?.course.title ?? fallback}</>;
}
