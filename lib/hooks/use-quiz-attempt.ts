"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import { isResendable } from "@/lib/courses/quiz-answers";
import type { QuizAnswers, QuizAttemptReply } from "@/types/courses.types";

/** Same answers, sent again at once after a lost reply: 1 try + this many resends. */
const MAX_RESENDS = 2;

/**
 * Sends one quiz attempt (`POST lessons/{id}/quiz-attempts`).
 *
 * - One request at a time: `submit` does nothing while `sending` (a double click).
 * - The body is the answers only. The attempt number is the server's.
 * - Network, timeout or 5xx: the SAME answers are sent again right away. Inside
 *   10 s the server answers a resend with the stored result (`resent: true`, no
 *   attempt used, even on the last attempt or after passing), so a lost reply
 *   never costs a try. Any other error is the answer and is shown as is.
 *
 * Resolves with the reply, or `null` when it failed (`error` says why) or the
 * screen was left meanwhile.
 */
export function useQuizAttempt(lessonId: number) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<CourseError | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const submit = useCallback(
    async (answers: QuizAnswers): Promise<QuizAttemptReply | null> => {
      if (busy.current) return null;
      busy.current = true;
      setSending(true);
      setError(null);
      try {
        let lastError: CourseError | null = null;
        for (let i = 0; i <= MAX_RESENDS; i += 1) {
          try {
            return await courseLearningService.submitQuiz(lessonId, answers);
          } catch (e) {
            lastError = parseCourseError(e);
            if (!isResendable(lastError) || !alive.current) break;
          }
        }
        if (alive.current && lastError) setError(lastError);
        return null;
      } finally {
        busy.current = false;
        if (alive.current) setSending(false);
      }
    },
    [lessonId],
  );

  const clearError = useCallback(() => setError(null), []);

  return { submit, sending, error, clearError };
}
