import { CourseBuilder, CoursesAccessGuard } from "@/components/courses";

/**
 * One course for HQ (builder). The id is checked in the screen: a malformed one
 * is just a course that doesn't exist. What the caller may see is the server's
 * call (a course they may not open answers 404, never 403).
 */
export default function CourseBuilderPage() {
  return (
    <CoursesAccessGuard need="manage">
      <CourseBuilder />
    </CoursesAccessGuard>
  );
}
