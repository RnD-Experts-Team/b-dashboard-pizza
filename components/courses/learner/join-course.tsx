"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CourseCover } from "@/components/courses/shared/course-cover";
import { CoursesErrorState, useLoadingLabel } from "@/components/courses/shared/courses-states";
import { CourseTypeBadge } from "@/components/courses/shared/course-type-badge";
import { useCourseBreadcrumb } from "@/lib/hooks/use-course-breadcrumb";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useLibraryEntry } from "@/lib/hooks/use-library-entry";
import { useStartCourse } from "@/lib/hooks/use-start-course";

/**
 * The course page of someone who has no enrollment (an announcement's button, a
 * shared link). A public course gets a Start button; anything else shows
 * `unavailable`. Nothing starts until the person presses it (no automatic re-read
 * either, even if the library says they are enrolled: a 404 that stays would loop).
 */
export function JoinCourse({
  courseId,
  onStarted,
  back,
  unavailable,
}: {
  courseId: number;
  /** The enrollment exists now: read the course again. */
  onStarted: () => void;
  back: ReactNode;
  unavailable: ReactNode;
}) {
  const t = useTranslations("courses.course.join");
  const tLibrary = useTranslations("courses.library");
  const loadingLabel = useLoadingLabel();
  const errorText = useCourseErrorText();
  const entry = useLibraryEntry(courseId);
  const { startingId, start } = useStartCourse();
  useCourseBreadcrumb(courseId, entry.item?.course.title);

  if (entry.loading) {
    return (
      <div className="space-y-4" role="status" aria-busy="true" aria-label={loadingLabel}>
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }
  if (entry.error) {
    return (
      <div className="space-y-4">
        {back}
        <CoursesErrorState error={entry.error} onRetry={entry.retry} />
      </div>
    );
  }
  if (!entry.item) return <>{unavailable}</>;

  const { course } = entry.item;
  const begin = async () => {
    const err = await start(course.id);
    if (!err) onStarted();
    else if (err.code === "NOT_FOUND") {
      toast.error(tLibrary("gone"));
      entry.retry();
    } else if (err.code !== "CANCELLED") toast.error(errorText(err));
  };

  return (
    <div className="space-y-5">
      {back}
      <section className="@container overflow-hidden rounded-xl border bg-card text-card-foreground">
        <div className="flex flex-col gap-4 p-4 @xl:flex-row @xl:gap-5 @xl:p-5">
          <CourseCover url={course.cover_url} size="lg" className="@xl:w-44 @xl:shrink-0 @xl:self-start" />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 dir="auto" className="font-heading text-xl font-bold tracking-tight @xl:text-2xl">
                {course.title}
              </h1>
              <CourseTypeBadge type={course.course_type} />
            </div>
            <p className="text-xs text-muted-foreground">{tLibrary("lessons", { count: course.lessons_count })}</p>
            {course.description && (
              <p dir="auto" className="max-w-prose whitespace-pre-line text-sm text-muted-foreground">
                {course.description}
              </p>
            )}
            <p className="text-sm text-muted-foreground">{t("hint")}</p>
            <Button type="button" onClick={() => void begin()} disabled={startingId !== null} className="min-w-36">
              {startingId !== null && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {t("start")}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
