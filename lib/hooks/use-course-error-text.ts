"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { CourseError, parseCourseError } from "@/lib/courses/errors";

/**
 * Turns any failure of a Courses call into a sentence in the user's language.
 *
 * The UI branches on `error.code`, never on the server's text; the server's own
 * `message` is only the last resort for a code we have no sentence for (it is
 * safe to show, but it is English). Codes that carry numbers (`allowed`
 * attempts, `Retry-After`) interpolate them.
 *
 *   const errorText = useCourseErrorText();
 *   toast.error(errorText(err));
 */
export function useCourseErrorText(): (error: unknown) => string {
  const t = useTranslations("courses.errors");

  return useCallback(
    (error: unknown): string => {
      const err = error instanceof CourseError ? error : parseCourseError(error);

      switch (err.code) {
        case "QUIZ_NO_ATTEMPTS_LEFT":
          return t("QUIZ_NO_ATTEMPTS_LEFT", { allowed: err.allowedAttempts ?? 0 });
        case "RATE_LIMITED":
          return err.retryAfterSeconds != null
            ? t("RATE_LIMITED_WAIT", { seconds: err.retryAfterSeconds })
            : t("RATE_LIMITED");
        case "COURSE_NOT_READY":
        case "COURSE_NOT_PUBLISHED":
        case "COURSE_ARCHIVED":
        case "COURSE_STATUS_TRANSITION":
        case "LESSON_ORDER_MISMATCH":
        case "LESSON_LOCKED":
        case "LESSON_HAS_PROGRESS":
        case "QUIZ_LOCKED":
        case "QUIZ_INVALID":
        case "QUIZ_ALREADY_PASSED":
        case "VIDEO_UPLOAD_NOT_FOUND":
        case "VIDEO_UPLOAD_INCOMPLETE":
        case "VIDEO_UPLOAD_INVALID":
        case "VIDEO_UPLOAD_BUSY":
        case "ENROLLMENT_NOT_ACTIVE":
        case "NOT_AUTHENTICATED":
        case "FORBIDDEN":
        case "USER_TOKEN_ONLY":
        case "AUTH_UNAVAILABLE":
        case "NOT_FOUND":
        case "PAYLOAD_TOO_LARGE":
        case "TIMEOUT":
        case "NETWORK":
        case "SERVER":
        case "CONFIG_MISSING":
        case "CANCELLED":
          return t(err.code);
        case "VALIDATION": {
          // Laravel's own sentence for the first field is the most useful thing we have.
          const first = Object.values(err.fieldErrors)[0];
          return first || t("VALIDATION");
        }
        default:
          return err.message || t("UNKNOWN");
      }
    },
    [t],
  );
}
