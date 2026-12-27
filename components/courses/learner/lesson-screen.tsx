"use client";

import { useCallback, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Info, Lock, SearchX, WifiOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CoursesEmptyState, CoursesErrorState, useLoadingLabel } from "@/components/courses/shared/courses-states";
import { ProgressBar } from "@/components/courses/shared/progress-bar";
import type { CourseError } from "@/lib/courses/errors";
import { clampPercent, formatDuration } from "@/lib/courses/format";
import { useCourseBreadcrumb } from "@/lib/hooks/use-course-breadcrumb";
import { useLearnerCourse } from "@/lib/hooks/use-learner-course";
import type { LearnerCourse, LearnerLesson, LearnerQuiz, LearnerVideo, ProgressReply } from "@/types/courses.types";
import { LessonDonePanel } from "./lesson-done-panel";
import { LessonTypeIcon, lessonHref } from "./lesson-state-icon";

// The player (progress tracker, controls) is only needed by video lessons.
const CoursePlayer = dynamic(() => import("./course-player").then((m) => m.CoursePlayer), {
  ssr: false,
  loading: () => <Skeleton className="aspect-video w-full rounded-xl" />,
});
import { QuizLesson } from "./quiz-lesson";
import { COMPLETE_AT_PERCENT } from "@/lib/courses/watch-tracker";

/** Automatic re-reads of the course after the video fails to load; the Reload button is unlimited. */
const MAX_AUTO_RELOADS = 2;
/** Two re-reads closer than this are one (a broken link would otherwise loop). */
const RELOAD_COOLDOWN_MS = 3000;

interface Completion {
  nextLessonId: number | null;
  courseCompleted: boolean;
}

/**
 * One lesson. A video lesson shows the player; a quiz lesson shows its questions.
 * The lesson list beside it (or below on a narrow screen) lets a learner move
 * between the lessons that are open; locked ones say what to finish first.
 */
export function LessonScreen() {
  const params = useParams();
  const locale = useLocale();
  const t = useTranslations("courses.lesson");
  const rawCourse = String(params?.courseId ?? "");
  const rawLesson = String(params?.lessonId ?? "");
  const courseId = /^\d+$/.test(rawCourse) ? Number(rawCourse) : null;
  const lessonId = /^\d+$/.test(rawLesson) ? Number(rawLesson) : null;
  const courseHref = `/${locale}/dashboard/courses/${courseId ?? ""}`;

  const { course, loading, error, reload, refetch, applySummary } = useLearnerCourse(courseId);
  useCourseBreadcrumb(courseId, course?.course.title);

  const lessons = course ? [...course.lessons].sort((a, b) => a.position - b.position) : [];
  const index = lessons.findIndex((l) => l.id === lessonId);
  const lesson = index >= 0 ? lessons[index] : null;

  if (courseId === null || lessonId === null) return <Unavailable href={`/${locale}/dashboard/courses`} />;
  if (loading && !course) return <LessonSkeleton />;
  if (error && !course) {
    return error.code === "NOT_FOUND" ? (
      // The course page offers Start when this is a public course not joined yet.
      <Unavailable href={courseHref} />
    ) : (
      <div className="space-y-4">
        <BackToCourse href={courseHref} />
        <CoursesErrorState error={error} onRetry={reload} />
      </div>
    );
  }
  if (!course) return null;
  if (!lesson) return <Unavailable href={courseHref} />;

  const done = lessons.filter((l) => l.state === "done").length;
  const isVideo = lesson.state !== "locked" && !(lesson.type === "quiz" && lesson.quiz) && Boolean(lesson.video);

  // The title row. A video lesson puts it under the picture; the others open with it.
  const header = (
    <header className="flex flex-col gap-3 @[34rem]:flex-row @[34rem]:items-start @[34rem]:justify-between">
      <div className="min-w-0 space-y-1.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="font-medium tabular-nums text-foreground">
            {t("position", { n: index + 1, total: lessons.length })}
          </span>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1">
            <LessonTypeIcon type={lesson.type} />
            {lesson.type === "quiz" ? t("type.quiz") : t("type.video")}
          </span>
          <span aria-hidden>·</span>
          <span>{lesson.is_required ? t("required") : t("optional")}</span>
        </p>
        <h1 dir="auto" className="font-heading text-xl font-bold leading-snug tracking-tight">
          {lesson.title}
        </h1>
      </div>
      <StepButtons lessons={lessons} index={index} courseId={courseId} locale={locale} />
    </header>
  );

  return (
    <div className="space-y-4">
      <BackToCourse href={courseHref} title={course.course.title} />

      {/* One console: the lesson on the left, the course on the right, a single frame. */}
      <section className="@container overflow-hidden rounded-2xl border bg-card text-card-foreground">
        <div className="grid @[58rem]:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 border-b @[58rem]:border-b-0 @[58rem]:border-e">
            {isVideo && lesson.video ? (
              <VideoLesson
                key={lesson.id}
                lesson={lesson}
                video={lesson.video}
                lessons={lessons}
                index={index}
                courseId={courseId}
                locale={locale}
                courseHref={courseHref}
                refetch={refetch}
                applySummary={applySummary}
                header={header}
              />
            ) : (
              <div className="space-y-5 p-4 @[34rem]:p-6">
                {header}
                {lesson.state === "locked" ? (
                  <LockedCard lesson={lesson} lessons={lessons} courseId={courseId} locale={locale} />
                ) : lesson.type === "quiz" && lesson.quiz ? (
                  <QuizLessonView
                    key={lesson.id}
                    lesson={lesson}
                    quiz={lesson.quiz}
                    lessons={lessons}
                    index={index}
                    courseId={courseId}
                    locale={locale}
                    courseHref={courseHref}
                    refetch={refetch}
                    applySummary={applySummary}
                  />
                ) : (
                  <Unavailable href={courseHref} />
                )}
              </div>
            )}
          </div>

          <CourseRail
            lessons={lessons}
            currentId={lesson.id}
            courseId={courseId}
            locale={locale}
            courseTitle={course.course.title}
            courseHref={courseHref}
            done={done}
          />
        </div>
      </section>
    </div>
  );
}

/* ── The video lesson ─────────────────────────────────────────────────────── */

function VideoLesson({
  lesson,
  video,
  lessons,
  index,
  courseId,
  locale,
  courseHref,
  refetch,
  applySummary,
  header,
}: {
  header: React.ReactNode;
  lesson: LearnerLesson;
  video: LearnerVideo;
  lessons: LearnerLesson[];
  index: number;
  courseId: number;
  locale: string;
  courseHref: string;
  refetch: () => Promise<LearnerCourse | null>;
  applySummary: (s: ProgressReply["course"]) => void;
}) {
  const t = useTranslations("courses.lesson");

  // The player keeps the video it started with: a re-read after "lesson complete"
  // brings a freshly signed link, and swapping it would restart the picture. Only a
  // failed load takes the new link.
  const [playerVideo, setPlayerVideo] = useState(video);
  const [percent, setPercent] = useState(video.percent);
  const [ignored, setIgnored] = useState(false);
  const [saveError, setSaveError] = useState<CourseError | null>(null);
  const [lockedNow, setLockedNow] = useState(false);
  const [completion, setCompletion] = useState<Completion | null>(null);

  const autoReloads = useRef(0);
  const lastReloadAt = useRef(0);

  const onReply = useCallback(
    (reply: ProgressReply) => {
      setSaveError(null);
      setPercent(reply.percent);
      setIgnored(reply.ignored_seconds > 0);
      applySummary(reply.course);
      if (reply.completed_now) {
        setCompletion({
          nextLessonId: reply.next_lesson_id,
          courseCompleted: reply.course.status === "completed",
        });
        // Unlocks the next lesson, and the free-mode flags if the course is done.
        void refetch();
      }
    },
    [applySummary, refetch],
  );

  const onProgressError = useCallback((err: CourseError) => {
    if (err.code === "LESSON_LOCKED") setLockedNow(true);
    else setSaveError(err);
  }, []);

  const onMediaError = useCallback(
    async (_position: number, manual: boolean) => {
      if (!manual && autoReloads.current >= MAX_AUTO_RELOADS) return;
      const now = Date.now();
      if (now - lastReloadAt.current < RELOAD_COOLDOWN_MS && !manual) return;
      lastReloadAt.current = now;
      if (!manual) autoReloads.current += 1;
      const fresh = await refetch();
      const next = fresh?.lessons.find((l) => l.id === lesson.id)?.video;
      if (next) setPlayerVideo(next);
    },
    [lesson.id, refetch],
  );

  // Done before this visit, or just now.
  const done = completion !== null || lesson.state === "done";
  const nextInOrder = lessons.slice(index + 1).find((l) => l.state !== "locked") ?? null;
  const nextLessonId = completion ? completion.nextLessonId : (nextInOrder?.id ?? null);

  if (lockedNow) {
    return <LockedCard lesson={lesson} lessons={lessons} courseId={courseId} locale={locale} />;
  }

  return (
    <div>
      {/* The picture sits on black, as wide as the window is tall allows (16:9), so the
          controls under it are never pushed off-screen; a narrow column just fills. */}
      <div className="bg-black">
        <div className="mx-auto" style={{ maxWidth: "calc((100dvh - 20rem) * 16 / 9)" }}>
          <CoursePlayer
            lessonId={lesson.id}
            title={lesson.title}
            video={playerVideo}
            onReply={onReply}
            onProgressError={onProgressError}
            onMediaError={onMediaError}
            className="rounded-none border-0"
          />
        </div>
      </div>
      {/* How much was watched, as a hairline flush under the picture. */}
      <ProgressBar value={clampPercent(percent)} label={t("watchedLabel")} className="h-1 rounded-none" />

      <div className="space-y-4 p-4 @[34rem]:p-6">
        {header}

        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="tabular-nums">{t("watched", { percent: clampPercent(percent) })}</span>
          {!done && (
            <>
              <span aria-hidden>·</span>
              <span>{t("doneAt", { percent: COMPLETE_AT_PERCENT })}</span>
            </>
          )}
        </p>

        {saveError && (
          <Note icon={WifiOff} tone="warn">
            {saveError.code === "NOT_AUTHENTICATED" ? t("saveError.signedOut") : t("saveError.retry")}
          </Note>
        )}
        {ignored && !saveError && <Note icon={Info}>{t("ignored")}</Note>}

        {done && (
          <LessonDonePanel
            courseCompleted={completion?.courseCompleted ?? false}
            nextLessonId={nextLessonId}
            courseId={courseId}
            locale={locale}
            courseHref={courseHref}
          />
        )}
      </div>
    </div>
  );
}

function Note({
  icon: Icon,
  tone,
  children,
}: {
  icon: typeof Info;
  tone?: "warn";
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs",
        tone === "warn"
          ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
          : "bg-muted/40 text-muted-foreground",
      )}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </div>
  );
}

/* ── Locked, quiz, missing ────────────────────────────────────────────────── */

function LockedCard({
  lesson,
  lessons,
  courseId,
  locale,
}: {
  lesson: LearnerLesson;
  lessons: LearnerLesson[];
  courseId: number;
  locale: string;
}) {
  const t = useTranslations("courses.lesson");
  const blocking = lessons.find((l) => l.id === lesson.blocking_lesson_id);
  const href = blocking
    ? lessonHref(locale, courseId, blocking.id)
    : `/${locale}/dashboard/courses/${courseId}`;
  return (
    <CoursesEmptyState
      icon={Lock}
      title={t("locked.title")}
      body={blocking ? t("locked.body", { title: blocking.title }) : t("locked.generic")}
      action={
        <Button variant="outline" size="sm" asChild>
          <Link href={href}>{blocking ? t("locked.go") : t("backToCourse")}</Link>
        </Button>
      }
    />
  );
}

function QuizLessonView({
  lesson,
  quiz,
  lessons,
  index,
  courseId,
  locale,
  courseHref,
  refetch,
  applySummary,
}: {
  lesson: LearnerLesson;
  quiz: LearnerQuiz;
  lessons: LearnerLesson[];
  index: number;
  courseId: number;
  locale: string;
  courseHref: string;
  refetch: () => Promise<LearnerCourse | null>;
  applySummary: (s: ProgressReply["course"]) => void;
}) {
  const [lockedNow, setLockedNow] = useState(false);
  const onLocked = useCallback(() => setLockedNow(true), []);
  const nextInOrder = lessons.slice(index + 1).find((l) => l.state !== "locked") ?? null;

  if (lockedNow) {
    return <LockedCard lesson={lesson} lessons={lessons} courseId={courseId} locale={locale} />;
  }
  return (
    <QuizLesson
      lesson={lesson}
      quiz={quiz}
      nextLessonId={nextInOrder?.id ?? null}
      courseId={courseId}
      locale={locale}
      courseHref={courseHref}
      refetch={refetch}
      applySummary={applySummary}
      onLocked={onLocked}
    />
  );
}

function Unavailable({ href }: { href: string }) {
  const t = useTranslations("courses.lesson");
  return (
    <div className="space-y-4">
      <CoursesEmptyState
        icon={SearchX}
        title={t("unavailable.title")}
        body={t("unavailable.body")}
        action={
          <Button variant="outline" size="sm" asChild>
            <Link href={href}>{t("unavailable.action")}</Link>
          </Button>
        }
      />
    </div>
  );
}

function BackToCourse({ href, title }: { href: string; title?: string }) {
  const t = useTranslations("courses.lesson");
  return (
    <Link
      href={href}
      className="group inline-flex max-w-full items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowLeft className="h-4 w-4 shrink-0 transition-transform group-hover:-translate-x-0.5 rtl:rotate-180 rtl:group-hover:translate-x-0.5" aria-hidden />
      <span className="truncate" dir="auto">
        {title ?? t("backToCourse")}
      </span>
    </Link>
  );
}

/* ── The course as a row of steps, and previous / next ───────────────────── */

/**
 * The course beside the lesson: its name, how far along, then every lesson on a
 * vertical line (done = green tick, here = filled, locked = lock). On a wide screen it is
 * exactly as tall as the lesson and scrolls on its own; on a narrow one it sits below.
 */
function CourseRail({
  lessons,
  currentId,
  courseId,
  locale,
  courseTitle,
  courseHref,
  done,
}: {
  lessons: LearnerLesson[];
  currentId: number;
  courseId: number;
  locale: string;
  courseTitle: string;
  courseHref: string;
  done: number;
}) {
  const t = useTranslations("courses.lesson");
  const pct = lessons.length ? clampPercent((done / lessons.length) * 100) : 0;
  return (
    <aside className="relative min-w-0 @[58rem]:min-h-80">
      <nav aria-label={t("nav")} className="flex flex-col @[58rem]:absolute @[58rem]:inset-0">
        <div className="shrink-0 space-y-2.5 border-b px-5 py-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t("nav")}</p>
          <Link href={courseHref} dir="auto" className="block truncate font-heading text-sm font-semibold hover:underline">
            {courseTitle}
          </Link>
          <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
            <ProgressBar value={pct} label={t("nav")} className="h-1.5 flex-1" />
            <span className="shrink-0 tabular-nums">{t("navDone", { done, total: lessons.length })}</span>
          </div>
        </div>

        <ol className="min-h-0 flex-1 overflow-y-auto py-2">
          {lessons.map((l, i) => {
            const locked = l.state === "locked";
            const current = l.id === currentId;
            const finished = l.state === "done";
            const last = i === lessons.length - 1;
            const meta =
              l.type === "quiz"
                ? t("type.quiz")
                : [t("type.video"), l.video ? formatDuration(l.video.duration_seconds) : ""].filter(Boolean).join(" · ");
            const inner = (
              <>
                <span
                  className={cn(
                    "relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border bg-card text-[11px] font-semibold tabular-nums",
                    current && "border-primary bg-primary text-primary-foreground",
                    finished && !current && "border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
                    locked && "text-muted-foreground",
                  )}
                >
                  {finished ? <Check className="h-3.5 w-3.5" aria-hidden /> : locked ? <Lock className="h-3 w-3" aria-hidden /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    dir="auto"
                    className={cn("block text-sm leading-snug", current ? "font-semibold" : "font-medium", locked && "text-muted-foreground")}
                  >
                    {l.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{meta}</span>
                </span>
              </>
            );
            return (
              <li key={l.id} className="relative">
                {!last && <span aria-hidden className="absolute start-[2.125rem] top-9 -bottom-2 w-px -translate-x-1/2 bg-border" />}
                {locked ? (
                  <div className="flex items-start gap-3 px-5 py-3" aria-disabled="true">
                    {inner}
                  </div>
                ) : (
                  <Link
                    href={lessonHref(locale, courseId, l.id)}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex items-start gap-3 px-5 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none",
                      current && "bg-muted/60",
                    )}
                  >
                    {inner}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </aside>
  );
}

/** Previous / next lesson, at the end of the lesson's title row. Next waits while it is locked. */
function StepButtons({
  lessons,
  index,
  courseId,
  locale,
}: {
  lessons: LearnerLesson[];
  index: number;
  courseId: number;
  locale: string;
}) {
  const t = useTranslations("courses.lesson");
  const prev = index > 0 ? lessons[index - 1] : null;
  const next = index < lessons.length - 1 ? lessons[index + 1] : null;
  if (!prev && !next) return null;
  return (
    <div className="flex shrink-0 items-center gap-2">
      {prev && (
        <Button variant="outline" size="sm" asChild className="gap-1.5">
          <Link href={lessonHref(locale, courseId, prev.id)}>
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
            {t("previousShort")}
          </Link>
        </Button>
      )}
      {next &&
        (next.state === "locked" ? (
          <Button variant="outline" size="sm" disabled title={t("nextLocked")} className="gap-1.5">
            <Lock className="h-3.5 w-3.5" aria-hidden />
            {t("nextShort")}
          </Button>
        ) : (
          <Button size="sm" asChild className="gap-1.5">
            <Link href={lessonHref(locale, courseId, next.id)}>
              {t("nextShort")}
              <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
            </Link>
          </Button>
        ))}
    </div>
  );
}

function LessonSkeleton() {
  const loadingLabel = useLoadingLabel();
  return (
    <div className="space-y-4" role="status" aria-busy="true" aria-label={loadingLabel}>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-8 w-72 max-w-full" />
      <Skeleton className="aspect-video w-full rounded-xl" />
    </div>
  );
}
