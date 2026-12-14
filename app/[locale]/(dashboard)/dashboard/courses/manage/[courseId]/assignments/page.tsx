import { AssignCourse, CoursesAccessGuard } from "@/components/courses";

/**
 * Give one course to people (HQ). The id is checked in the screen: a malformed one
 * is just a course that doesn't exist. Whether the course may be assigned (it must
 * be published) and who may do it are the server's call.
 */
export default function AssignCoursePage() {
  return (
    <CoursesAccessGuard need="manage">
      <AssignCourse />
    </CoursesAccessGuard>
  );
}
