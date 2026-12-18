"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useBreadcrumbLabels } from "@/lib/store/breadcrumb-labels.store";

/**
 * Puts a course's title in the breadcrumbs in place of its id. Works from any
 * courses URL (`…/courses/manage/7/assignments`, `…/courses/7/lessons/3`,
 * `…/courses/reports/7`): it finds the crumb whose segment is the course id and
 * registers the title for that crumb's href. Does nothing until the title is known.
 */
export function useCourseBreadcrumb(courseId: number | string | null | undefined, title: string | null | undefined) {
  const pathname = usePathname();
  const setLabel = useBreadcrumbLabels((s) => s.setLabel);

  useEffect(() => {
    if (courseId === null || courseId === undefined || !title) return;
    const segments = pathname.split("/");
    const start = segments.indexOf("courses");
    if (start < 0) return;
    const at = segments.indexOf(String(courseId), start + 1);
    if (at < 0) return;
    setLabel(segments.slice(0, at + 1).join("/"), title);
  }, [courseId, title, pathname, setLabel]);
}
