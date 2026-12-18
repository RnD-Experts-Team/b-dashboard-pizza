import { LearnerCourse } from "@/components/courses";

/**
 * A course as its learner sees it. This is where a course notification lands.
 * The id is checked in the screen: a malformed one, or a course that is not
 * assigned to the caller, is simply "not available" (the API answers 404).
 */
export default function LearnerCoursePage() {
  return <LearnerCourse />;
}
