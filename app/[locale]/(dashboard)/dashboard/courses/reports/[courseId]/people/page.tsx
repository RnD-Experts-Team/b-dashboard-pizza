import { redirect } from "next/navigation";

/** `/reports/{id}/people` has no page of its own: it is the course's report (the breadcrumb target). */
export default async function CourseReportPeopleRedirect({
  params,
}: {
  params: Promise<{ locale: string; courseId: string }>;
}) {
  const { locale, courseId } = await params;
  redirect(`/${locale}/dashboard/courses/reports/${courseId}`);
}
