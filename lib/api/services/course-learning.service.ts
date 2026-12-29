import { COURSES_BASE, cleanParams, getToken, request, seg, unwrap } from "@/lib/courses/http";
import { CourseError, courseErrorFromResponse } from "@/lib/courses/errors";
import { withSecureLearnerStreams } from "@/lib/courses/stream-url";
import type {
  CourseLibraryItem,
  CourseLibraryQuery,
  LearnerCourse,
  LearningList,
  Paginator,
  ProgressPayload,
  ProgressReply,
  QuizAnswers,
  QuizAttemptReply,
  StartCourseResult,
} from "@/types/courses.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Learner — the caller's OWN courses (any signed-in user)                  */
/*                                                                            */
/*  A course the caller has no enrollment in, or that is not published,       */
/*  answers 404 ("This course is not available"). A PUBLIC one they can       */
/*  start themselves from the course library.                                 */
/* ────────────────────────────────────────────────────────────────────────── */

/** A progress report that has not answered by now is given up (the caller backs off and retries). */
export const PROGRESS_TIMEOUT_MS = 10_000;

export const courseLearningService = {
  /** `GET course-library` — public, published courses. A bare paginator (no `data` envelope). */
  async library(
    query: CourseLibraryQuery = {},
    signal?: AbortSignal,
  ): Promise<Paginator<CourseLibraryItem>> {
    return request<Paginator<CourseLibraryItem>>({
      method: "GET",
      url: `${COURSES_BASE}/course-library`,
      params: cleanParams(query),
      signal,
    });
  },

  /**
   * `POST course-library/{id}/start` — safe to call twice (`created: false` the second
   * time). 404 = not public, or not published.
   */
  async start(courseId: number, signal?: AbortSignal): Promise<StartCourseResult> {
    return unwrap(
      await request<{ data: StartCourseResult }>({
        method: "POST",
        url: `${COURSES_BASE}/course-library/${seg(courseId)}/start`,
        data: {},
        signal,
      }),
    );
  },

  /** `GET course-learning` — `to_do` is already sorted (overdue first, then nearest due date). */
  async list(signal?: AbortSignal): Promise<LearningList> {
    return unwrap(
      await request<{ data: LearningList }>({
        method: "GET",
        url: `${COURSES_BASE}/course-learning`,
        signal,
      }),
    );
  },

  /**
   * `GET course-learning/{id}` — lessons with `state` (done / open / locked).
   * Re-read it after a lesson completes to unlock the next one. A locked lesson
   * carries no video url and no questions.
   */
  async get(courseId: number, signal?: AbortSignal): Promise<LearnerCourse> {
    return withSecureLearnerStreams(
      unwrap(
        await request<{ data: LearnerCourse }>({
          method: "GET",
          url: `${COURSES_BASE}/course-learning/${seg(courseId)}`,
          signal,
        }),
      ),
    );
  },

  /**
   * `POST lessons/{id}/progress` — `{ segments, position }`. An EMPTY `segments`
   * on play starts the server's clock. A 429 carries `retryAfterSeconds`.
   */
  async reportProgress(
    lessonId: number,
    payload: ProgressPayload,
    signal?: AbortSignal,
  ): Promise<ProgressReply> {
    return unwrap(
      await request<{ data: ProgressReply }>({
        method: "POST",
        url: `${COURSES_BASE}/lessons/${seg(lessonId)}/progress`,
        data: payload,
        signal,
        timeout: PROGRESS_TIMEOUT_MS,
      }),
    );
  },

  /**
   * The same report when the page is being left or hidden: `fetch` with
   * `keepalive` (a normal request would be cancelled by the browser). NOT
   * `sendBeacon` — it cannot send the bearer header. Rejects with a `CourseError`
   * like `reportProgress`; on a real page unload nobody is left to read it.
   */
  async reportProgressOnLeave(lessonId: number, payload: ProgressPayload): Promise<ProgressReply> {
    const token = getToken();
    if (!token) {
      throw new CourseError({ code: "NOT_AUTHENTICATED", message: "You must be signed in." });
    }
    // Own controller + timer: `AbortSignal.timeout` is missing in older browsers, and a
    // request that never ends would leave the hook's `inFlight` set for good.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROGRESS_TIMEOUT_MS);
    try {
      let res: Response;
      try {
        res = await fetch(`${COURSES_BASE}/lessons/${seg(lessonId)}/progress`, {
          method: "POST",
          keepalive: true,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } catch (e) {
        const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
        throw new CourseError({
          code: timedOut ? "TIMEOUT" : "NETWORK",
          message: e instanceof Error ? e.message : "Network error.",
          networkFailure: true,
        });
      }
      if (!res.ok) throw await courseErrorFromResponse(res);
      return unwrap((await res.json()) as { data: ProgressReply });
    } finally {
      clearTimeout(timer);
    }
  },

  /**
   * `POST lessons/{id}/quiz-attempts` — answers ONLY (`{ "questionId": [optionIds] }`,
   * a skipped question left out). Never an attempt number: the server numbers
   * them. The same answers inside 10 s are a resend (`resent: true`, no attempt used).
   */
  async submitQuiz(
    lessonId: number,
    answers: QuizAnswers,
    signal?: AbortSignal,
  ): Promise<QuizAttemptReply> {
    return unwrap(
      await request<{ data: QuizAttemptReply }>({
        method: "POST",
        url: `${COURSES_BASE}/lessons/${seg(lessonId)}/quiz-attempts`,
        data: { answers },
        signal,
      }),
    );
  },
};
