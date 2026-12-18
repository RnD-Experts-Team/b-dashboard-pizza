"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Download, Loader2, PencilLine, RefreshCw, SearchX, Users } from "lucide-react";
import { SearchableSelect, type SearchableSelectOption } from "@/components/shared/searchable-select";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CoursesEmptyState, CoursesErrorState } from "@/components/courses/shared/courses-states";
import { CourseStatusBadge } from "@/components/courses/shared/course-status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { courseReportsService } from "@/lib/api/services/course-reports.service";
import { saveBlob } from "@/lib/courses/download";
import { parseCourseError } from "@/lib/courses/errors";
import {
  REPORT_MAX_PER_PAGE,
  reportFiltersFromParams,
  reportFiltersToExportQuery,
  reportFiltersToParams,
  type ReportFilters as Filters,
} from "@/lib/courses/report-url";
import { useCourseBreadcrumb } from "@/lib/hooks/use-course-breadcrumb";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCourseResource } from "@/lib/hooks/use-course-resource";
import { useCourseStores } from "@/lib/hooks/use-course-stores";
import { useCoursesAccess } from "@/lib/hooks/use-courses-access";
import { ReportCharts } from "./report-charts";
import { ReportPeopleDialog, type PeopleSelection } from "./report-people-dialog";

const ALL = "__all__";

/**
 * The report of ONE course as charts: where everyone is, how far along, and each
 * store — click any bar or slice to see the people behind it in a popup. Everyone is
 * read in one go (pages of 200) so the charts and the popup always agree. Only the
 * store filter exists (in the URL); Export to Excel sends it too.
 */
export function CourseReport() {
  const t = useTranslations("courses.reports");
  const params = useParams();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const errorText = useCourseErrorText();
  const access = useCoursesAccess();

  const raw = String(params?.courseId ?? "");
  const courseId = /^\d+$/.test(raw) ? Number(raw) : null;
  const backHref = `/${locale}/dashboard/courses?tab=reports`;

  const filters = useMemo(
    () => reportFiltersFromParams(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const report = useCourseResource(
    courseId === null ? null : `${courseId}:${filters.store ?? ""}`,
    async (signal) => {
      const query = { store: filters.store ?? undefined, per_page: REPORT_MAX_PER_PAGE };
      const first = await courseReportsService.report(courseId as number, { ...query, page: 1 }, signal);
      const rows = [...first.people.data];
      for (let page = 2; page <= first.people.last_page; page++) {
        const next = await courseReportsService.report(courseId as number, { ...query, page }, signal);
        rows.push(...next.people.data);
      }
      return { course: first.course, summary: first.summary, rows };
    },
  );
  useCourseBreadcrumb(courseId, report.data?.course.title);
  const { stores, loading: storesLoading } = useCourseStores();
  const [exporting, setExporting] = useState(false);

  const [selection, setSelection] = useState<PeopleSelection | null>(null);

  const setFilters = useCallback(
    (next: Filters) => {
      const qs = reportFiltersToParams(next, new URLSearchParams(searchParams.toString())).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const doExport = useCallback(async () => {
    if (courseId === null || exporting) return;
    setExporting(true);
    try {
      const { blob, filename } = await courseReportsService.exportXlsx(courseId, reportFiltersToExportQuery(filters));
      saveBlob(blob, filename);
      toast.success(t("export.done", { name: filename }));
    } catch (e) {
      toast.error(errorText(parseCourseError(e)));
    } finally {
      setExporting(false);
    }
  }, [courseId, exporting, filters, errorText, t]);

  if (courseId === null) {
    return <NotAvailable href={backHref} />;
  }
  if (report.loading && !report.data) return <ReportSkeleton />;
  if (report.error && !report.data) {
    return report.error.code === "NOT_FOUND" ? (
      <NotAvailable href={backHref} />
    ) : (
      <div className="space-y-4">
        <BackLink href={backHref} />
        <CoursesErrorState error={report.error} onRetry={() => void report.reload()} />
      </div>
    );
  }
  if (!report.data) return null;

  const { course, summary, rows } = report.data;

  const storeOptions: SearchableSelectOption<string>[] = [
    { value: ALL, label: t("filters.allStores") },
    ...(stores ?? []).map((st) => ({ value: st.store_number, label: st.name || st.store_number, hint: st.store_number })),
  ];

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <BackLink href={backHref} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 dir="auto" className="font-heading text-2xl font-bold tracking-tight break-words">
                {course.title}
              </h1>
              <CourseStatusBadge status={course.status} />
            </div>
            <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-full sm:w-52">
              <SearchableSelect<string>
                options={storeOptions}
                value={filters.store ?? ALL}
                onChange={(value) => setFilters({ ...filters, store: value === ALL ? null : value, page: 1 })}
                searchPlaceholder={t("filters.searchIn")}
                emptyText={t("filters.noMatches")}
                loading={storesLoading}
                disabled={!stores && !storesLoading}
                ariaLabel={t("filters.storeLabel")}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label={t("refresh")}
              title={t("refresh")}
              disabled={report.loading || report.refreshing}
              onClick={async () => {
                const err = await report.refresh();
                if (err) toast.error(errorText(err));
              }}
            >
              <RefreshCw className={cn("h-4 w-4", report.refreshing && "animate-spin")} />
            </Button>
            <Button type="button" variant="outline" onClick={() => void doExport()} disabled={exporting}>
              {exporting ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Download className="me-2 h-4 w-4" />}
              {exporting ? t("export.working") : t("export.button")}
            </Button>
            {access.canManage && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/${locale}/dashboard/courses/manage/${course.id}`}>
                  <PencilLine className="me-1.5 h-4 w-4" />
                  {t("editCourse")}
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <CoursesEmptyState
          icon={Users}
          title={t("empty.title")}
          body={t("empty.body")}
          action={
            access.canManage ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/${locale}/dashboard/courses/manage/${course.id}/assignments`}>{t("empty.assign")}</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className={cn("transition-opacity", report.refreshing && "opacity-70")}>
          <ReportCharts rows={rows} summary={summary} stores={stores} onPick={setSelection} />
        </div>
      )}

      <ReportPeopleDialog
        courseId={course.id}
        selection={selection}
        onClose={() => setSelection(null)}
        onChanged={() => void report.refresh()}
      />
    </div>
  );
}

function BackLink({ href }: { href: string }) {
  const t = useTranslations("courses.reports");
  return (
    <Button variant="ghost" size="sm" asChild className="-ms-2 gap-1.5">
      <Link href={href}>
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
        {t("back")}
      </Link>
    </Button>
  );
}

function NotAvailable({ href }: { href: string }) {
  const t = useTranslations("courses.reports.notAvailable");
  return (
    <CoursesEmptyState
      icon={SearchX}
      title={t("title")}
      body={t("body")}
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={href}>{t("action")}</Link>
        </Button>
      }
    />
  );
}

function ReportSkeleton() {
  return (
    <div className="space-y-5" aria-hidden>
      <div className="space-y-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-16 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-[5fr_7fr]">
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}
