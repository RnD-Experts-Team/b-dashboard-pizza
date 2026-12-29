"use client";

import { useLoadingLabel } from "@/components/courses/shared/courses-states";
import { Suspense, useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpenCheck, ClipboardList, GraduationCap, Library, Users, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCoursesAccess } from "@/lib/hooks/use-courses-access";
import { useLocaleDir } from "@/lib/hooks/use-locale-dir";
import { usePublicCourses } from "@/lib/hooks/use-public-courses";
import { COURSE_FILTER_KEYS } from "@/lib/courses/list-url";
import { LearnTab } from "./learner/learn-tab";
import { LibraryTab } from "./learner/library-tab";
import { ManageTab } from "./manage/manage-tab";
import { PeopleTab } from "./reports/people-tab";
import { ReportsTab } from "./reports/reports-tab";
import {
  DEFAULT_COURSES_TAB,
  parseCoursesTab,
  visibleTabs,
  type CoursesTab,
} from "@/lib/courses/access";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Courses home — one page, tabs by permission.                              */
/*                                                                            */
/*    learn    my courses                     (every signed-in user)          */
/*    library  public courses to start        (every signed-in user)          */
/*    manage   build, assign                  (manage courses)                */
/*    reports  progress of one course         (view course reports)           */
/*    people   one person's history           (view course reports)           */
/*                                                                            */
/*  The sidebar item is gated by the two list rules; the tabs by their own    */
/*  rule. A `?tab=` the user may not open falls back to "learn" WITHOUT        */
/*  rewriting the URL, so a deep link still works once the auth rules load.   */
/* ────────────────────────────────────────────────────────────────────────── */

const TAB_ICONS: Record<CoursesTab, LucideIcon> = {
  learn: GraduationCap,
  library: Library,
  manage: ClipboardList,
  reports: BookOpenCheck,
  people: Users,
};

export function CoursesHome() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <CoursesHomeScreen />
    </Suspense>
  );
}

function HomeSkeleton() {
  const loadingLabel = useLoadingLabel();
  return (
    <div className="space-y-6" role="status" aria-busy="true" aria-label={loadingLabel}>
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-10 w-72 max-w-full" />
      <Skeleton className="h-56 w-full" />
    </div>
  );
}

function CoursesHomeScreen() {
  const t = useTranslations("courses");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const dir = useLocaleDir();
  const access = useCoursesAccess();

  const publicCourses = usePublicCourses();
  const requested = parseCoursesTab(searchParams.get("tab"));
  // A link straight to the library keeps its place while the server is being asked.
  // If the server could not be asked, the tab stays: it shows its own error and retry.
  const library =
    publicCourses === "yes" || publicCourses === "unknown" || (publicCourses === "checking" && requested === "library");

  const tabs = useMemo(
    () => visibleTabs(access, { library }),
    [access.canLearn, access.canManage, access.canReport, access.canSearchPeople, access.canManageEnrollments, library], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const tab: CoursesTab = requested && tabs.includes(requested) ? requested : DEFAULT_COURSES_TAB;

  const setTab = useCallback(
    (next: string) => {
      const q = new URLSearchParams(searchParams.toString());
      if (next === DEFAULT_COURSES_TAB) q.delete("tab");
      else q.set("tab", next);
      // Filters and paging belong to one tab: don't carry them over to another.
      COURSE_FILTER_KEYS.forEach((key) => q.delete(key));
      const qs = q.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t(publicCourses === "yes" ? "description" : "descriptionAssigned")} />

      <Tabs value={tab} onValueChange={setTab} dir={dir}>
        {/* A person who can only learn has one tab: no bar to choose from. */}
        {tabs.length > 1 && (
        <div className="-mx-1 overflow-x-auto px-1">
          <TabsList className="h-auto w-max flex-nowrap gap-1 p-1">
            {tabs.map((value) => {
              const Icon = TAB_ICONS[value];
              return (
                <TabsTrigger key={value} value={value} className="gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  {t(`tabs.${value}`)}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        )}

        {tabs.map((value) => (
          <TabsContent key={value} value={value} className={tabs.length > 1 ? "mt-4" : "mt-0"}>
            {tab === value &&
              (value === "learn" ? (
                <LearnTab />
              ) : value === "library" ? (
                <LibraryTab />
              ) : value === "manage" ? (
                <ManageTab />
              ) : value === "reports" ? (
                <ReportsTab />
              ) : (
                <PeopleTab />
              ))}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
