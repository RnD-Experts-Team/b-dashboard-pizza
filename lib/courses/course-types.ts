import { typeNameKey } from "@/lib/calendar/calendar-types";
import type { CourseType } from "@/types/courses.types";

/**
 * The course Type list, pure helpers (no React, no network). Same rules as the
 * calendar's Type list, which the server mirrors: a name is 1 to 40 characters
 * after trimming, unique ignoring case.
 */

export const COURSE_TYPE_NAME_MAX = 40;

export type CourseTypeNameProblem = "empty" | "tooLong" | "taken";

/** The name as it is sent: trimmed, inner whitespace collapsed to single spaces. */
export function normalizeCourseTypeName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

/** What is wrong with a name, or null. `exceptId` is the type being renamed. */
export function checkCourseTypeName(
  name: string,
  types: readonly CourseType[],
  exceptId?: number,
): CourseTypeNameProblem | null {
  const trimmed = normalizeCourseTypeName(name);
  if (!trimmed) return "empty";
  if (trimmed.length > COURSE_TYPE_NAME_MAX) return "tooLong";
  const key = typeNameKey(trimmed);
  return types.some((t) => t.id !== exceptId && typeNameKey(t.name) === key) ? "taken" : null;
}

/** By name, ignoring case (the server sorts too; this keeps a local add in place). */
export function sortCourseTypes(types: readonly CourseType[]): CourseType[] {
  return [...types].sort(
    (a, b) => typeNameKey(a.name).localeCompare(typeNameKey(b.name)) || a.id - b.id,
  );
}
