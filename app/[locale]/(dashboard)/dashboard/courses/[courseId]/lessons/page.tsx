import { redirect } from "next/navigation";

/** `/courses/{id}/lessons` is the course page (a breadcrumb target). */
export default async function CourseLessonsRedirect({
  params,
}: {
  params: Promise<{ locale: string; courseId: string }>;
}) {
  const { locale, courseId } = await params;
  redirect(`/${locale}/dashboard/courses/${courseId}`);
}
