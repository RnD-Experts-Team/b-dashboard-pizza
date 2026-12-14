import { redirect } from "next/navigation";

/** `/courses/reports` is the Reports tab of the Courses home (also the breadcrumb target). */
export default async function CoursesReportsRedirect({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale}/dashboard/courses?tab=reports`);
}
