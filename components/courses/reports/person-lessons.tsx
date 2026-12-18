"use client";

import { CheckCircle2, CircleDashed, ListChecks, PlusCircle, Video, XCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/courses/shared/progress-bar";
import { clampPercent, formatDuration, formatScore } from "@/lib/courses/format";
import { formatPoints } from "@/lib/courses/quiz-answers";
import type { QuizText } from "@/lib/hooks/use-quiz-text";
import type { PersonLessonReport, PersonQuizAttempt, PersonQuizStats, PersonVideoStats } from "@/types/courses.types";
import { SkipsCell, TimestampText } from "./report-cells";

/**
 * One person's work in a course, lesson by lesson. A lesson that was deleted
 * after they worked on it is greyed and says so: their progress stays in the
 * report. Quiz questions are shown in words only when `quizText` is known (the
 * viewer may also build the course); otherwise they stay ids.
 */
export function PersonLessons({
  lessons,
  quizText,
  canGrantAttempt,
  onGrantAttempt,
}: {
  lessons: PersonLessonReport[];
  quizText: Record<number, QuizText> | null;
  /** The viewer may manage enrollments and this enrollment is still active. */
  canGrantAttempt: boolean;
  onGrantAttempt: (lesson: PersonLessonReport) => void;
}) {
  const t = useTranslations("courses.reports.person");
  const ordered = [...lessons].sort((a, b) => a.position - b.position);

  return (
    <section className="space-y-3" aria-label={t("lessons")}>
      <h2 className="font-heading text-base font-semibold">{t("lessons")}</h2>
      <ol className="space-y-3">
        {ordered.map((lesson) => (
          <li
            key={lesson.id}
            id={`lesson-${lesson.id}`}
            className={cn("scroll-mt-20 space-y-3 rounded-xl border bg-card p-4", lesson.removed && "bg-muted/30 opacity-80")}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2.5">
                {lesson.type === "video" ? (
                  <Video className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                ) : (
                  <ListChecks className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                )}
                <div className="min-w-0">
                  <p dir="auto" className={cn("break-words text-sm font-medium", lesson.removed && "line-through decoration-muted-foreground/50")}>
                    {lesson.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {lesson.type === "video" ? t("video") : t("quiz")} ·{" "}
                    {lesson.is_required ? t("required") : t("optional")}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {lesson.removed && <Badge variant="outline">{t("removed")}</Badge>}
                <DoneMark completedAt={lesson.completed_at} />
              </div>
            </div>

            {lesson.video && <VideoStats stats={lesson.video} />}
            {lesson.quiz && (
              <QuizStats
                quiz={lesson.quiz}
                text={quizText?.[lesson.id] ?? null}
                canGrant={canGrantAttempt && !lesson.removed}
                onGrant={() => onGrantAttempt(lesson)}
              />
            )}
            {!lesson.video && !lesson.quiz && <p className="text-xs text-muted-foreground">{t("noWork")}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function DoneMark({ completedAt }: { completedAt: string | null }) {
  const t = useTranslations("courses.reports.person");
  if (!completedAt) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <CircleDashed className="h-3.5 w-3.5" aria-hidden />
        {t("notDone")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
      {t("doneOn")} <TimestampText value={completedAt} className="font-normal" />
    </span>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="text-sm tabular-nums">{children}</dd>
    </div>
  );
}

function VideoStats({ stats }: { stats: PersonVideoStats }) {
  const t = useTranslations("courses.reports.person.videoStats");
  const percent = clampPercent(stats.percent);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <ProgressBar value={percent} label={t("progress")} className="h-1.5 flex-1" />
        <span className="w-10 shrink-0 text-end text-xs tabular-nums">{percent}%</span>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label={t("watched")}>
          {formatDuration(stats.watched_seconds) || "0:00"} / {formatDuration(stats.duration_seconds) || "0:00"}
        </Stat>
        <Stat label={t("furthest")}>{formatDuration(stats.max_position) || "0:00"}</Stat>
        <Stat label={t("lastWatched")}>
          <TimestampText value={stats.last_watched_at} />
        </Stat>
        <Stat label={t("skips")}>
          <SkipsCell skipAttempts={stats.skip_attempts} ignoredSeconds={stats.ignored_seconds} />
        </Stat>
      </dl>
    </div>
  );
}

function QuizStats({
  quiz,
  text,
  canGrant,
  onGrant,
}: {
  quiz: PersonQuizStats;
  text: QuizText | null;
  canGrant: boolean;
  onGrant: () => void;
}) {
  const t = useTranslations("courses.reports.person.quizStats");
  const locale = useLocale();
  const allowed = quiz.max_attempts + quiz.extra_attempts;
  const left = Math.max(0, allowed - quiz.attempts_used);

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label={t("passMark")}>{quiz.pass_percent}%</Stat>
        <Stat label={t("attempts")}>
          {t("attemptsValue", { used: quiz.attempts_used, allowed })}
          {quiz.extra_attempts > 0 && (
            <span className="block text-[11px] text-muted-foreground">{t("extra", { count: quiz.extra_attempts })}</span>
          )}
        </Stat>
        <Stat label={t("best")}>{formatScore(quiz.best_score, locale) || "—"}</Stat>
        <Stat label={t("result")}>
          {quiz.passed ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              {t("passed")}
            </span>
          ) : quiz.attempts_used === 0 ? (
            <span className="text-muted-foreground">{t("notTaken")}</span>
          ) : left === 0 ? (
            <span className="text-destructive">{t("outOfAttempts")}</span>
          ) : (
            <span className="text-muted-foreground">{t("notPassed")}</span>
          )}
        </Stat>
      </dl>

      {quiz.attempts.length > 0 && <AttemptChart attempts={quiz.attempts} pass={quiz.pass_percent} />}

      {canGrant && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onGrant} disabled={quiz.passed}>
            <PlusCircle className="me-1.5 h-4 w-4" aria-hidden />
            {t("grant")}
          </Button>
          {quiz.passed && <span className="text-xs text-muted-foreground">{t("grantPassed")}</span>}
        </div>
      )}

      {quiz.attempts.length > 0 && (
        <details className="group rounded-lg border bg-background/50">
          <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground">
            {t("showAttempts", { count: quiz.attempts.length })}
          </summary>
          <ol className="divide-y border-t">
            {[...quiz.attempts]
              .sort((a, b) => a.attempt_no - b.attempt_no)
              .map((attempt) => (
                <Attempt key={attempt.attempt_no} attempt={attempt} text={text} />
              ))}
          </ol>
        </details>
      )}
    </div>
  );
}

/** Score of each attempt as a bar, with the pass mark drawn across them. */
function AttemptChart({ attempts, pass }: { attempts: PersonQuizAttempt[]; pass: number }) {
  const t = useTranslations("courses.reports.person.quizStats");
  const locale = useLocale();
  const sorted = [...attempts].sort((a, b) => a.attempt_no - b.attempt_no);
  return (
    <figure className="space-y-1.5" aria-label={t("chart")}>
      <figcaption className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t("chart")}</figcaption>
      <div className="relative h-20 rounded-md border bg-background/50 px-2">
        <div className="absolute inset-x-0 border-t border-dashed border-muted-foreground/60" style={{ bottom: `${clampPercent(pass)}%` }} aria-hidden>
          <span className="absolute -top-4 end-1 text-[10px] text-muted-foreground">{t("passLine", { percent: pass })}</span>
        </div>
        <ol className="relative flex h-full items-end justify-start gap-2">
          {sorted.map((a) => (
            <li key={a.attempt_no} className="flex h-full w-8 flex-col items-center justify-end" title={`${t("attemptN", { n: a.attempt_no })}: ${formatScore(a.score, locale)}`}>
              <span
                className={cn("w-full rounded-t", a.passed ? "bg-emerald-500" : "bg-muted-foreground/40")}
                style={{ height: `${Math.max(2, clampPercent(a.score))}%` }}
              />
            </li>
          ))}
        </ol>
      </div>
      <ol className="flex gap-2 ps-2 text-[10px] tabular-nums text-muted-foreground" aria-hidden>
        {sorted.map((a) => (
          <li key={a.attempt_no} className="w-8 text-center">
            #{a.attempt_no}
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Attempt({ attempt, text }: { attempt: PersonQuizAttempt; text: QuizText | null }) {
  const t = useTranslations("courses.reports.person.quizStats");
  const locale = useLocale();
  const ids = Array.from(new Set([...Object.keys(attempt.answers), ...Object.keys(attempt.points)]));
  return (
    <li className="space-y-2 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="font-semibold">{t("attemptN", { n: attempt.attempt_no })}</span>
        <span className="tabular-nums">{formatScore(attempt.score, locale)}</span>
        <span
          className={cn(
            "inline-flex items-center gap-1",
            attempt.passed ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground",
          )}
        >
          {attempt.passed ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <XCircle className="h-3.5 w-3.5" aria-hidden />}
          {attempt.passed ? t("passed") : t("notPassed")}
        </span>
        <TimestampText value={attempt.submitted_at} className="text-muted-foreground" />
      </div>
      {ids.length > 0 && (
        <ul className="space-y-1">
          {ids.map((qid) => {
            const q = text?.questions[qid];
            const picked = attempt.answers[qid] ?? [];
            const earned = attempt.points[qid] ?? 0;
            return (
              <li key={qid} className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
                <span dir="auto" className="min-w-0 flex-1 break-words">
                  <span className="text-muted-foreground">
                    {q ? q.text : t("questionId", { id: qid })}
                    {" — "}
                  </span>
                  {picked.length === 0
                    ? t("skipped")
                    : picked.map((oid) => q?.options[String(oid)] ?? `#${oid}`).join(", ")}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {q ? t("pointsOf", { earned: formatPoints(earned), max: formatPoints(q.points) }) : t("points", { earned: formatPoints(earned) })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
