import { redirect } from "next/navigation";

/** `/courses/manage` is the Manage tab of the Courses home (also the breadcrumb target). */
export default async function CoursesManageRedirect({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale}/dashboard/courses?tab=manage`);
}
