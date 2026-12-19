import { CoursesAccessGuard, PersonHistory } from "@/components/courses";

/** Every course of one person. */
export default function PersonHistoryPage() {
  return (
    <CoursesAccessGuard need="reports">
      <PersonHistory />
    </CoursesAccessGuard>
  );
}
