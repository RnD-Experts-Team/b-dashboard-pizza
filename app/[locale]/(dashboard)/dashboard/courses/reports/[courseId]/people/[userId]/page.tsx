import { CoursesAccessGuard, PersonReport } from "@/components/courses";

/** One person in one course (report, plus HQ actions for someone who may manage enrollments). */
export default function PersonReportPage() {
  return (
    <CoursesAccessGuard need="reports">
      <PersonReport />
    </CoursesAccessGuard>
  );
}
