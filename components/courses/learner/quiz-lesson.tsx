"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/courses/shared/progress-bar";
import { useAuthStore } from "@/lib/auth/auth.store";
import { answeredCount, buildAnswers, toggleOption, type Selection } from "@/lib/courses/quiz-answers";
import { loadLastAttempt, saveLastAttempt, type LastAttempt } from "@/lib/courses/quiz-last-attempt";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useQuizAttempt } from "@/lib/hooks/use-quiz-attempt";
import type {
  CourseProgressSummary,
  LearnerCourse,
  LearnerLesson,
  LearnerQuiz,
  QuizAttemptReply,
} from "@/types/courses.types";
import { LessonDonePanel } from "./lesson-done-panel";
import { QuizQuestion } from "./quiz-question";

/** What the learner is told right after a submit; kept until they try again. */
interface Outcome {
  reply: QuizAttemptReply;
  /** What they picked, so the result view can show it. */
  selection: Selection;
}

/** The numbers that change with every attempt; a reply is newer than the course read. */
interface Stats {
  used: number;
  left: number;
  best: number | null;
  passed: boolean;
}

function statsOf(quiz: LearnerQuiz): Stats {
  return { used: quiz.attempts_used, left: quiz.attempts_left, best: quiz.best_score, passed: quiz.passed };
}

/**
 * A quiz lesson. The server scores, numbers the attempts and decides what to
 * reveal; this screen only collects answers and shows the reply.
 *
 *   taking    → questions; Submit while attempts are left and it isn't passed
 *   result    → score, ✓/✗ per question; "Try again" if allowed
 *   finished  → passed, or out of attempts: the right answers (as the server
 *               revealed them) and the way on
 */
export function QuizLesson({
  lesson,
  quiz,
  nextLessonId,
  courseId,
  locale,
  courseHref,
  refetch,
  applySummary,
  onLocked,
}: {
  lesson: LearnerLesson;
  quiz: LearnerQuiz;
  /** The next open lesson in order, for a quiz that was passed before this visit. */
  nextLessonId: number | null;
  courseId: number;
  locale: string;
  courseHref: string;
  refetch: () => Promise<LearnerCourse | null>;
  applySummary: (s: CourseProgressSummary) => void;
  onLocked: () => void;
}) {
  const t = useTranslations("courses.quiz");
  const errorText = useCourseErrorText();
  const { submit, sending, error, clearError } = useQuizAttempt(lesson.id);

  const [selection, setSelection] = useState<Selection>({});
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [live, setLive] = useState<Stats | null>(null);
  const [completion, setCompletion] = useState<{ nextLessonId: number | null; courseCompleted: boolean } | null>(
    null,
  );
  const topRef = useRef<HTMLDivElement>(null);
  const userId = useAuthStore((s) => s.user?.id);

  const stats = live ?? statsOf(quiz);
  const questions = quiz.questions;
  const total = stats.used + stats.left;
  const finished = stats.passed || stats.left === 0;
  const answered = answeredCount(selection, questions);
  const done = completion !== null || lesson.state === "done" || stats.passed;

  // Opened again after the attempts are over: the server sends the right answers but
  // not what the person picked, so the last attempt kept on this device fills that in.
  const [saved, setSaved] = useState<LastAttempt | null>(null);
  useEffect(() => {
    setSaved(loadLastAttempt(userId, lesson.id, stats.used));
  }, [userId, lesson.id, stats.used]);

  const pick = useCallback(
    (questionId: number, type: "single" | "multiple", optionId: number) => {
      clearError();
      setSelection((prev) => ({ ...prev, [questionId]: toggleOption(type, prev[questionId], optionId) }));
    },
    [clearError],
  );

  const onSubmit = useCallback(async () => {
    const answers = buildAnswers(selection, questions);
    const reply = await submit(answers);
    if (!reply) return;
    setLive({ used: reply.attempts_used, left: reply.attempts_left, best: reply.best_score, passed: reply.passed });
    setOutcome({ reply, selection });
    saveLastAttempt(userId, lesson.id, {
      attemptNo: reply.attempt_no,
      score: reply.score,
      selection,
      points: reply.points,
    });
    applySummary(reply.course);
    if (reply.completed) {
      setCompletion({
        nextLessonId: reply.next_lesson_id,
        courseCompleted: reply.course.status === "completed",
      });
    }
    // Unlocks the next lesson, brings the revealed answers if they now apply.
    void refetch();
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selection, questions, submit, applySummary, refetch, userId, lesson.id]);

  // The server refused because the situation changed under us (another tab, a
  // lost reply): re-read and let the screen show where things really stand.
  const refused = error && (error.code === "QUIZ_ALREADY_PASSED" || error.code === "QUIZ_NO_ATTEMPTS_LEFT");
  const refusedCode = refused ? error.code : null;
  useEffect(() => {
    if (refusedCode) void refetch();
  }, [refusedCode, refetch]);
  const lockedNow = error?.code === "LESSON_LOCKED";
  useEffect(() => {
    if (lockedNow) onLocked();
  }, [lockedNow, onLocked]);

  const tryAgain = useCallback(() => {
    setOutcome(null);
    setSelection({});
    clearError();
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [clearError]);

  // Right options: the reply's `correct_options` when this visit just finished it,
  // else the flags the course read carries once `answers_revealed`.
  const correctByQuestion = useMemo(() => {
    if (outcome?.reply.correct_options) return outcome.reply.correct_options;
    if (quiz.answers_revealed) {
      const map: Record<string, number[]> = {};
      for (const q of questions) {
        map[String(q.id)] = q.options.filter((o) => o.is_correct).map((o) => o.id);
      }
      return map;
    }
    return null;
  }, [outcome, quiz.answers_revealed, questions]);

  const showingResult = outcome !== null;
  // A finished quiz opened afresh: review the last attempt when it is known.
  const review = outcome === null && finished ? saved : null;
  const finalDoneNext = completion ? completion.nextLessonId : nextLessonId;
  // The big "course complete" screen is for the moment it happens, not for every revisit.
  const finalCourseDone = completion?.courseCompleted ?? false;

  return (
    <div ref={topRef} className="scroll-mt-20 space-y-4">
      <QuizHeader quiz={quiz} stats={stats} total={total} finished={finished} showingResult={showingResult} />

      {outcome && <ResultCard reply={outcome.reply} finished={finished} total={total} />}

      {outcome === null && finished && <ReviewNote review={review} />}

      {done && finished && (outcome === null || outcome.reply.passed) && (
        <LessonDonePanel
          courseCompleted={finalCourseDone}
          nextLessonId={finalDoneNext}
          courseId={courseId}
          locale={locale}
          courseHref={courseHref}
        />
      )}

      <ol className="space-y-3">
        {questions.map((q, i) => {
          const id = String(q.id);
          const right = correctByQuestion ? (correctByQuestion[id] ?? []) : null;
          const reviewing = showingResult || finished;
          return (
            <li key={q.id}>
              <QuizQuestion
                number={i + 1}
                question={q}
                picked={outcome ? (outcome.selection[q.id] ?? []) : review ? (review.selection[q.id] ?? []) : (selection[q.id] ?? [])}
                onPick={(optionId) => pick(q.id, q.type, optionId)}
                disabled={sending}
                showResult={reviewing}
                earned={outcome ? (outcome.reply.points[id] ?? 0) : review ? (review.points[id] ?? 0) : undefined}
                correct={reviewing ? right : null}
              />
            </li>
          );
        })}
      </ol>

      {refused && (
        <ErrorLine>
          {error.code === "QUIZ_ALREADY_PASSED" ? t("errors.alreadyPassed") : errorText(error)}
        </ErrorLine>
      )}
      {error && !refused && !lockedNow && <ErrorLine>{errorText(error)}</ErrorLine>}

      {!finished && !showingResult && (
        <div className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card/95 px-4 py-3 shadow-sm backdrop-blur">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {t("answered", { done: answered, total: questions.length })}
            {answered < questions.length && <> · {t("skipHint")}</>}
          </p>
          <Button onClick={() => void onSubmit()} disabled={sending || questions.length === 0}>
            {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {sending ? t("sending") : t("submit")}
          </Button>
        </div>
      )}

      {finished && !stats.passed && (
        <div className="flex justify-end">
          <Button variant="outline" asChild>
            <Link href={courseHref}>{t("backToCourse")}</Link>
          </Button>
        </div>
      )}

      {showingResult && !finished && (
        <div className="flex justify-end">
          <Button onClick={tryAgain}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            {t("tryAgain")}
          </Button>
        </div>
      )}

      {refused && (
        <div className="flex justify-end">
          <Button variant="outline" onClick={() => void refetch().then(() => clearError())}>
            {t("refresh")}
          </Button>
        </div>
      )}
    </div>
  );
}

/* ── Pieces ───────────────────────────────────────────────────────────────── */

function QuizHeader({
  quiz,
  stats,
  total,
  finished,
  showingResult,
}: {
  quiz: LearnerQuiz;
  stats: Stats;
  total: number;
  finished: boolean;
  showingResult: boolean;
}) {
  const t = useTranslations("courses.quiz");
  const attemptNo = Math.min(stats.used + 1, total);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-card px-4 py-3 text-sm">
      <span className="font-medium">{t("passMark", { percent: quiz.pass_percent })}</span>
      <span className="text-muted-foreground">
        {finished || showingResult
          ? t("attemptsUsed", { used: stats.used, total })
          : t("attemptOf", { n: attemptNo, total })}
      </span>
      {stats.best !== null && (
        <span className="text-muted-foreground tabular-nums">{t("bestScore", { score: Math.round(stats.best) })}</span>
      )}
      {!finished && stats.left > 0 && (
        <span className="ms-auto text-xs text-muted-foreground">{t("attemptsLeft", { count: stats.left })}</span>
      )}
    </div>
  );
}

function ResultCard({
  reply,
  finished,
  total,
}: {
  reply: QuizAttemptReply;
  finished: boolean;
  total: number;
}) {
  const t = useTranslations("courses.quiz");
  const score = Math.round(reply.score);
  const passed = reply.passed;
  const Icon = passed ? CheckCircle2 : XCircle;
  return (
    <div role="status" aria-live="polite" className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <Icon
          className={cn(
            "mt-0.5 h-5 w-5 shrink-0",
            passed ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
          )}
          aria-hidden
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-heading text-base font-semibold">
            {passed ? t("result.passed") : finished ? t("result.outOfAttempts") : t("result.notPassed")}
          </p>
          <p className="text-sm text-muted-foreground">
            {passed
              ? t("result.passedBody", { score, pass: reply.pass_percent })
              : finished
                ? t("result.outOfAttemptsBody", { score, pass: reply.pass_percent, total })
                : t("result.notPassedBody", { score, pass: reply.pass_percent, count: reply.attempts_left })}
          </p>
          {reply.resent && <p className="pt-1 text-xs text-muted-foreground">{t("result.resent")}</p>}
        </div>
        <p className="font-heading text-3xl font-bold tabular-nums">{score}%</p>
      </div>
      <ProgressBar value={Math.max(0, Math.min(100, score))} label={t("result.scoreLabel")} />
    </div>
  );
}

/**
 * Above the questions of a finished quiz that is opened again: says whose answers are
 * marked. With the last attempt known: "Your answers from attempt 4 (60%) are marked,
 * green is right". Without it (another device, cleared storage) only the right answers
 * can be shown, and it says so instead of leaving the learner to wonder.
 */
function ReviewNote({ review }: { review: LastAttempt | null }) {
  const t = useTranslations("courses.quiz.review");
  return (
    <p className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
      {review ? t("withAnswers", { n: review.attemptNo, score: Math.round(review.score) }) : t("rightOnly")}
    </p>
  );
}

function ErrorLine({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </div>
  );
}
