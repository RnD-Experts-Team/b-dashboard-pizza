"use client";

import { useEffect, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import { CourseError } from "@/lib/courses/errors";
import { useCoursesAccess } from "@/lib/hooks/use-courses-access";
import { CoursesErrorState, CoursesListSkeleton } from "./courses-states";

/**
 * Keeps a screen the caller's permission does not open from calling the API at
 * all (the call would only answer 403).
 *
 *   need="manage"   the editor and the assign screen   (`manage courses`)
 *   need="reports"  reports and a person's history     (`view course reports`)
 *
 * A user who holds ONLY `view course reports` and opens a course's editor is not
 * shown an error: the editor answers 403 for them, so they are sent to the same
 * course's report page, which is where the Courses list leads them anyway.
 * Anyone else gets the plain "no access" card.
 */
export function CoursesAccessGuard({
  need,
  children,
}: {
  need: "manage" | "reports";
  children: ReactNode;
}) {
  const access = useCoursesAccess();
  const router = useRouter();
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const rawCourseId = params?.courseId as string | undefined;
  const courseId = rawCourseId && /^\d{1,12}$/.test(rawCourseId) ? rawCourseId : null;

  const allowed = need === "manage" ? access.canManage : access.canReport;
  const reportHref =
    need === "manage" && access.canReport && courseId
      ? `/${locale}/dashboard/courses/reports/${courseId}`
      : null;

  useEffect(() => {
    if (!allowed && reportHref) router.replace(reportHref);
  }, [allowed, reportHref, router]);

  if (allowed) return <>{children}</>;
  if (reportHref) return <CoursesListSkeleton />;

  return (
    <CoursesErrorState
      error={new CourseError({ code: "FORBIDDEN", message: "Forbidden", status: 403 })}
      backHref={`/${locale}/dashboard/courses`}
    />
  );
}
