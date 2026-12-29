import { filenameFromDisposition } from "@/lib/courses/download";
import {
  COURSES_BASE,
  cleanParams,
  request,
  requestWithHeaders,
  seg,
  unwrap,
} from "@/lib/courses/http";
import type {
  CourseReport,
  PersonCourseReport,
  PersonHistory,
  ReportQuery,
} from "@/types/courses.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Reports (HQ) — `view course reports`                                      */
/* ────────────────────────────────────────────────────────────────────────── */

/** A whole filtered list can take a while to build. */
const EXPORT_TIMEOUT_MS = 125_000;

export const courseReportsService = {
  /**
   * `GET course-reports/{id}` — summary cards (follow `store` only) + the paged people table,
   * for one `source` at a time (`assigned` when not sent).
   */
  async report(
    courseId: number,
    query: ReportQuery = {},
    signal?: AbortSignal,
  ): Promise<CourseReport> {
    return unwrap(
      await request<{ data: CourseReport }>({
        method: "GET",
        url: `${COURSES_BASE}/course-reports/${seg(courseId)}`,
        params: cleanParams(query),
        signal,
      }),
    );
  },

  /** `GET course-reports/{id}/people/{userId}` — one person, one course, lesson by lesson. */
  async person(
    courseId: number,
    userId: number,
    signal?: AbortSignal,
  ): Promise<PersonCourseReport> {
    return unwrap(
      await request<{ data: PersonCourseReport }>({
        method: "GET",
        url: `${COURSES_BASE}/course-reports/${seg(courseId)}/people/${seg(userId)}`,
        signal,
      }),
    );
  },

  /** `GET course-people/{userId}` — every course of one person. */
  async history(userId: number, signal?: AbortSignal): Promise<PersonHistory> {
    return unwrap(
      await request<{ data: PersonHistory }>({
        method: "GET",
        url: `${COURSES_BASE}/course-people/${seg(userId)}`,
        signal,
      }),
    );
  },

  /**
   * `GET course-reports/{id}/export` — the xlsx of the WHOLE filtered list (the
   * report's own filters, no paging). It needs the bearer, so it is fetched as a
   * Blob and saved by the caller (`saveBlob`), not linked to.
   */
  async exportXlsx(
    courseId: number,
    query: Omit<ReportQuery, "page" | "per_page"> = {},
    signal?: AbortSignal,
  ): Promise<{ blob: Blob; filename: string }> {
    const { data, headers } = await requestWithHeaders<Blob>({
      method: "GET",
      url: `${COURSES_BASE}/course-reports/${seg(courseId)}/export`,
      params: cleanParams(query),
      headers: { Accept: "*/*" },
      responseType: "blob",
      timeout: EXPORT_TIMEOUT_MS,
      signal,
    });
    // One file per source, named like the server does when its header does not reach us.
    const fallback =
      query.source === "self"
        ? `course-${courseId}-report-self-started-${new Date().toISOString().slice(0, 10)}.xlsx`
        : `course-${courseId}-report.xlsx`;
    return {
      blob: data,
      filename: filenameFromDisposition(headers["content-disposition"], fallback),
    };
  },
};
