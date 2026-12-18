import { redirect } from "next/navigation";

/** `/courses/people` is the People tab of the Courses home (also the breadcrumb target). */
export default async function CoursesPeopleRedirect({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale}/dashboard/courses?tab=people`);
}
