import { CoursesHome } from "@/components/courses";

/**
 * Courses (ToolboxPizza training). One page, tabs by permission — see
 * `components/courses/courses-home.tsx`. The sidebar item is always shown (every
 * signed-in user has their own courses); each other tab needs a global permission,
 * see `lib/courses/access.ts`.
 */
export default function CoursesPage() {
  return <CoursesHome />;
}
