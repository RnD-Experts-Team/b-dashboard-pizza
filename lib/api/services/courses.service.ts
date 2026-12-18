import { buildNestedFormData, payloadHasFiles } from "@/lib/api/form-data";
import {
  COVER_UPLOAD_TIMEOUT_MS,
  COURSES_BASE,
  cleanParams,
  request,
  seg,
  unwrap,
} from "@/lib/courses/http";
import { withSecureStream, withSecureStreams } from "@/lib/courses/stream-url";
import type {
  AddLessonPayload,
  AssignPayload,
  AssignResult,
  BuilderLesson,
  Course,
  CourseAudience,
  CourseDetail,
  CourseListQuery,
  CreateCoursePayload,
  DeleteEnrollmentResult,
  Enrollment,
  Paginator,
  UpdateCoursePayload,
  UpdateEnrollmentPayload,
  UpdateLessonPayload,
} from "@/types/courses.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Courses (HQ) — ToolboxPizza via /api/toolbox/*                           */
/*                                                                            */
/*  manage courses: build, lessons, assign, enrollments. `list` and           */
/*  `audience` also accept `view course reports`. Updates are POST, never     */
/*  PUT. Every failure is a `CourseError` (lib/courses/errors.ts).            */
/* ────────────────────────────────────────────────────────────────────────── */

/** JSON, or multipart when a File is in the payload (booleans become "1"/"0"). */
function body(payload: object): { data: object; timeout?: number } {
  if (!payloadHasFiles(payload)) return { data: payload };
  // A multipart body skips null, which would silently keep a type the form cleared:
  // an empty string reaches Laravel as null.
  const multipart =
    "course_type_id" in payload && payload.course_type_id === null
      ? { ...payload, course_type_id: "" }
      : payload;
  return { data: buildNestedFormData(multipart), timeout: COVER_UPLOAD_TIMEOUT_MS };
}

export const coursesService = {
  /** `GET courses` — a Laravel paginator (not wrapped in `data`). */
  async list(query: CourseListQuery = {}, signal?: AbortSignal): Promise<Paginator<Course>> {
    return request<Paginator<Course>>({
      method: "GET",
      url: `${COURSES_BASE}/courses`,
      params: cleanParams(query),
      signal,
    });
  },

  /** `GET courses/{id}` — the builder. */
  async get(courseId: number, signal?: AbortSignal): Promise<CourseDetail> {
    return withSecureStreams(
      unwrap(
        await request<{ data: CourseDetail }>({
        method: "GET",
        url: `${COURSES_BASE}/courses/${seg(courseId)}`,
        signal,
      }),
      ),
    );
  },

  /** `POST courses` — always creates a draft. */
  async create(payload: CreateCoursePayload): Promise<CourseDetail> {
    return withSecureStreams(
      unwrap(
        await request<{ data: CourseDetail }>({
        method: "POST",
        url: `${COURSES_BASE}/courses`,
        ...body(payload),
      }),
      ),
    );
  },

  /**
   * `POST courses/{id}` — send only what changed: title, description, cover,
   * remove_cover, status, lesson_order (EVERY lesson id, in the new order).
   */
  async update(courseId: number, payload: UpdateCoursePayload): Promise<CourseDetail> {
    return withSecureStreams(
      unwrap(
        await request<{ data: CourseDetail }>({
        method: "POST",
        url: `${COURSES_BASE}/courses/${seg(courseId)}`,
        ...body(payload),
      }),
      ),
    );
  },

  /** `POST courses/{id}/lessons` — a video lesson (`upload_uuid`) or a quiz lesson. */
  async addLesson(courseId: number, payload: AddLessonPayload): Promise<BuilderLesson> {
    return withSecureStream(
      unwrap(
        await request<{ data: BuilderLesson }>({
        method: "POST",
        url: `${COURSES_BASE}/courses/${seg(courseId)}/lessons`,
        data: payload,
      }),
      ),
    );
  },

  /** `POST courses/{id}/lessons/{lessonId}` — `questions` replaces the whole list. */
  async updateLesson(
    courseId: number,
    lessonId: number,
    payload: UpdateLessonPayload,
  ): Promise<BuilderLesson> {
    return withSecureStream(
      unwrap(
        await request<{ data: BuilderLesson }>({
        method: "POST",
        url: `${COURSES_BASE}/courses/${seg(courseId)}/lessons/${seg(lessonId)}`,
        data: payload,
      }),
      ),
    );
  },

  /** `POST courses/{id}/lessons/{lessonId}/transcode` → 202 with the lesson: queue the video's lower qualities again. */
  async retryTranscode(courseId: number, lessonId: number): Promise<BuilderLesson> {
    return withSecureStream(
      unwrap(
        await request<{ data: BuilderLesson }>({
          method: "POST",
          url: `${COURSES_BASE}/courses/${seg(courseId)}/lessons/${seg(lessonId)}/transcode`,
        }),
      ),
    );
  },

  /** `DELETE courses/{id}/lessons/{lessonId}` → 204. */
  async deleteLesson(courseId: number, lessonId: number): Promise<void> {
    await request<void>({
      method: "DELETE",
      url: `${COURSES_BASE}/courses/${seg(courseId)}/lessons/${seg(lessonId)}`,
    });
  },

  /** `GET course-audience?search=` — people only come back for 2+ characters. */
  async audience(search?: string, signal?: AbortSignal): Promise<CourseAudience> {
    return unwrap(
      await request<{ data: CourseAudience }>({
        method: "GET",
        url: `${COURSES_BASE}/course-audience`,
        params: cleanParams({ search }),
        signal,
      }),
    );
  },

  /**
   * `POST courses/{id}/assignments`. With `dry_run: true` nothing is written
   * (200): always preview first, then send the same body without it (201).
   * `announce` (default true on the server) turns the targeted announcement and
   * the bell notification on or off; it travels in the payload as is.
   */
  async assign(courseId: number, payload: AssignPayload): Promise<AssignResult> {
    return unwrap(
      await request<{ data: AssignResult }>({
        method: "POST",
        url: `${COURSES_BASE}/courses/${seg(courseId)}/assignments`,
        data: payload,
      }),
    );
  },

  /** `POST course-enrollments/{id}` — move the due date and/or grant ONE extra attempt. */
  async updateEnrollment(
    enrollmentId: number,
    payload: UpdateEnrollmentPayload,
  ): Promise<Enrollment> {
    return unwrap(
      await request<{ data: Enrollment }>({
        method: "POST",
        url: `${COURSES_BASE}/course-enrollments/${seg(enrollmentId)}`,
        data: payload,
      }),
    );
  },

  /** `DELETE course-enrollments/{id}` — word the toast by `result`. */
  async deleteEnrollment(enrollmentId: number): Promise<DeleteEnrollmentResult> {
    return unwrap(
      await request<{ data: DeleteEnrollmentResult }>({
        method: "DELETE",
        url: `${COURSES_BASE}/course-enrollments/${seg(enrollmentId)}`,
      }),
    );
  },
};
