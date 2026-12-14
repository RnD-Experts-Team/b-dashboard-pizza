import { COURSES_BASE, getToken, request, seg, unwrap } from "@/lib/courses/http";
import { withSecureLearnerStreams } from "@/lib/courses/stream-url";
import type {
  LearnerCourse,
  LearningList,
  ProgressPayload,
  ProgressReply,
  QuizAnswers,
  QuizAttemptReply,
} from "@/types/courses.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Learner — the caller's OWN courses (any signed-in user)                  */
/*                                                                            */
/*  A course that is not assigned to the caller, not published, or            */
/*  unassigned answers 404 ("This course is not available").                  */
/* ────────────────────────────────────────────────────────────────────────── */

export const courseLearningService = {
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
      }),
    );
  },

  /**
   * The same report when the page is being left: `fetch` with `keepalive` (a
   * normal request would be cancelled by the browser). NOT `sendBeacon` — it
   * cannot send the bearer header. Best effort: never throws, the reply is ignored.
   */
  reportProgressOnLeave(lessonId: number, payload: ProgressPayload): void {
    const token = getToken();
    if (!token) return;
    try {
      void fetch(`${COURSES_BASE}/lessons/${seg(lessonId)}/progress`, {
        method: "POST",
        keepalive: true,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }).catch(() => {});
    } catch {
      /* the page is going away; nobody to tell */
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
