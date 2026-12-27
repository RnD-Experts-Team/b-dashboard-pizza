"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatTimestamp } from "@/lib/courses/dates";
import { needsPager } from "@/lib/courses/pager";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { RelativeTime, TicketsPagination } from "@/components/toolbox-tickets";
import { ConfirmDialog } from "@/components/toolbox-tickets/admin/confirm-dialog";
import { CourseCover } from "@/components/courses/shared/course-cover";
import { CourseStatusBadge } from "@/components/courses/shared/course-status-badge";
import { CourseTypeBadge } from "@/components/courses/shared/course-type-badge";
import { PublicBadge } from "@/components/courses/shared/public-badge";
import { useEverTrue } from "@/lib/hooks/use-ever-true";
import { coursesService } from "@/lib/api/services/courses.service";
import { parseCourseError } from "@/lib/courses/errors";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import type { Course, Paginator, UpdateCoursePayload } from "@/types/courses.types";
import { CourseProgress } from "./course-progress";
import { CourseRowActions } from "./course-row-actions";

/** Loads the first time Edit is chosen, then stays mounted. */
const EditDetailsDialog = dynamic(
  () => import("@/components/courses/builder/edit-details-dialog").then((m) => m.EditDetailsDialog),
  { ssr: false },
);

export function courseHref(locale: string, courseId: number): string {
  return `/${locale}/dashboard/courses/manage/${courseId}`;
}

/** The pager is the Tickets one (same look); it wants its own page shape. */
function toPagerPage(page: Paginator<Course>) {
  return {
    items: page.data,
    currentPage: page.current_page,
    lastPage: page.last_page,
    perPage: page.per_page,
    from: page.from ?? null,
    to: page.to ?? null,
    total: page.total,
  };
}

interface CoursesTableProps {
  page: Paginator<Course>;
  refreshing?: boolean;
  onPageChange: (page: number) => void;
  onPerPageChange: (perPage: number) => void;
  /** A course was archived: read the list again. */
  onChanged: () => void;
}

/**
 * The HQ course list. md+: a compact table; below: one card per course (cover,
 * title, status, progress and the actions), never a table squeezed onto a phone.
 * Progress is ONE cell: the bar of who is where (completed / in progress / not
 * started) with overdue called out only when there is some.
 */
export function CoursesTable({ page, refreshing, onPageChange, onPerPageChange, onChanged }: CoursesTableProps) {
  const t = useTranslations("courses.manage.list");
  const tb = useTranslations("courses.builder");
  const tType = useTranslations("courses.types");
  const errorText = useCourseErrorText();
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const rows = page.data;
  // The course stays remembered while the dialog fades out, so its name doesn't blank.
  const [archiving, setArchiving] = useState<Course | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const askArchive = (course: Course) => {
    setArchiving(course);
    setArchiveOpen(true);
  };

  // Edit opens its popup right on the list; the page never changes.
  const [editing, setEditing] = useState<Course | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const editMounted = useEverTrue(editOpen);
  const askEdit = (course: Course) => {
    setEditing(course);
    setEditOpen(true);
  };
  const saveEdit = async (payload: UpdateCoursePayload) => {
    if (!editing) return;
    await coursesService.update(editing.id, payload);
    onChanged();
  };

  /** Rejects after telling the user, so the confirm dialog stays open to retry. */
  const archive = async () => {
    if (!archiving) return;
    try {
      await coursesService.update(archiving.id, { status: "archived" });
      toast.success(tb("transitioned.archive"));
      onChanged();
    } catch (e) {
      toast.error(errorText(parseCourseError(e)));
      onChanged(); // a refusal usually means the list was out of date
      throw e;
    }
  };

  return (
    <div className={cn("space-y-3 transition-opacity", refreshing && "opacity-70")} data-slot="courses-table">
      {/* md+: compact table */}
      <div className={cn("hidden overflow-hidden rounded-xl border bg-card", rows.length > 0 && "md:block")}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start">{t("course")}</th>
                <th className="px-3 py-2 text-start">{tType("column")}</th>
                <th className="px-3 py-2 text-start">{t("status")}</th>
                <th className="px-3 py-2 text-end">{t("lessons")}</th>
                <th className="px-3 py-2 text-start">{t("progress")}</th>
                <th className="px-3 py-2 text-end">{t("updated")}</th>
                <th className="px-3 py-2 text-end">{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((course) => (
                <tr key={course.id} className="group border-t transition-colors hover:bg-muted/40">
                  <td className="max-w-0 min-w-64 px-3 py-2.5">
                    <Link href={courseHref(locale, course.id)} className="flex min-w-0 items-center gap-3 outline-none">
                      <CourseCover url={course.cover_url} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium group-hover:underline">{course.title}</span>
                        {course.created_by && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {t("by", { name: course.created_by.name })}
                          </span>
                        )}
                      </span>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">
                    {course.course_type ? (
                      <CourseTypeBadge type={course.course_type} />
                    ) : (
                      <span className="text-xs text-muted-foreground" aria-label={tType("noType")}>
                        &mdash;
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CourseStatusBadge status={course.status} label={course.status_label} />
                      <PublicBadge isPublic={course.is_public} />
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-end tabular-nums">{course.lessons_count}</td>
                  <td className="px-3 py-2.5">
                    <CourseProgress counts={course.counts} compact />
                  </td>
                  <td
                    className="px-3 py-2.5 text-end text-xs whitespace-nowrap text-muted-foreground"
                    title={formatTimestamp(course.updated_at, locale)}
                  >
                    <RelativeTime value={course.updated_at} />
                  </td>
                  <td className="px-2 py-2.5">
                    <CourseRowActions
                      course={course}
                      detailsHref={courseHref(locale, course.id)}
                      assignHref={`${courseHref(locale, course.id)}/assignments`}
                      onEdit={askEdit}
                      onArchive={askArchive}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* < md: one card per course */}
      <ul className="space-y-3 md:hidden">
        {rows.map((course) => (
          <li key={course.id} className="rounded-xl border bg-card p-3 shadow-sm">
            <div className="flex items-start gap-3">
              <Link href={courseHref(locale, course.id)} className="shrink-0" tabIndex={-1} aria-hidden>
                <CourseCover url={course.cover_url} size="md" />
              </Link>
              <div className="min-w-0 flex-1">
                <Link
                  href={courseHref(locale, course.id)}
                  className="block text-sm font-medium leading-snug break-words hover:underline"
                >
                  {course.title}
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                  <span>{t("lessonsCount", { count: course.lessons_count })}</span>
                  <span aria-hidden>·</span>
                  <RelativeTime value={course.updated_at} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <CourseStatusBadge status={course.status} label={course.status_label} />
                  <CourseTypeBadge type={course.course_type} />
                  <PublicBadge isPublic={course.is_public} />
                </div>
              </div>
              <CourseRowActions
                course={course}
                detailsHref={courseHref(locale, course.id)}
                assignHref={`${courseHref(locale, course.id)}/assignments`}
                onEdit={askEdit}
                onArchive={askArchive}
                className="-me-1 -mt-1 shrink-0"
              />
            </div>
            <div className="mt-3 border-t pt-3">
              <CourseProgress counts={course.counts} className="min-w-0" />
            </div>
          </li>
        ))}
      </ul>

      {needsPager(page.total) && (
        <TicketsPagination page={toPagerPage(page)} onPageChange={onPageChange} onPerPageChange={onPerPageChange} />
      )}

      {editMounted && editing && (
        <EditDetailsDialog open={editOpen} onOpenChange={setEditOpen} course={editing} onSave={saveEdit} />
      )}

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title={tb("archiveConfirm.title")}
        description={tb("archiveConfirm.description", { title: archiving?.title ?? "" })}
        confirmLabel={tb("actions.archive")}
        destructive
        onConfirm={archive}
      />
    </div>
  );
}
