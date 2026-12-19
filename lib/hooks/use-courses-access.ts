"use client";

import { useMemo } from "react";
import { useAuthStore } from "@/lib/auth/auth.store";
import { coursesAccessFor, type CoursesAccess } from "@/lib/courses/access";

/**
 * What the signed-in user may do in Courses (see `lib/courses/access.ts`).
 *
 * Read from the user's GLOBAL permissions and global roles, exactly as the
 * backend's COURSES_PERMISSIONS.md prescribes. No auth rule is probed: the
 * learner side has no permission at all, and a rule-based check hid the whole
 * feature from everyone who only learns.
 */
export function useCoursesAccess(): CoursesAccess {
  const globalPermissions = useAuthStore((s) => s.globalPermissions);
  const globalRoles = useAuthStore((s) => s.user?.globalRoles);

  return useMemo(
    () => coursesAccessFor(globalPermissions, (globalRoles ?? []).map((r) => r.name)),
    [globalPermissions, globalRoles],
  );
}
