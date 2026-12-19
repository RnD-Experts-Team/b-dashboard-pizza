import { CourseReport, CoursesAccessGuard } from "@/components/courses";

/**
 * One course's report for HQ. The id is checked in the screen; what the caller
 * may see is the server's call (a course they may not open answers 404).
 */
export default function CourseReportPage() {
  return (
    <CoursesAccessGuard need="reports">
      <CourseReport />
    </CoursesAccessGuard>
  );
}
