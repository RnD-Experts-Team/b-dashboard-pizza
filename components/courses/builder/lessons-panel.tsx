"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  GripVertical,
  ListChecks,
  MoreHorizontal,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCw,
  Trash2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/toolbox-tickets/admin/confirm-dialog";
import { CoursesEmptyState } from "@/components/courses/shared/courses-states";
import { coursesService } from "@/lib/api/services/courses.service";
import { parseCourseError } from "@/lib/courses/errors";
import { formatBytes, formatDuration } from "@/lib/courses/format";
import { moveItem, orderedLessonIds, sameOrder } from "@/lib/courses/reorder";
import { isTranscoding } from "@/lib/courses/video-quality";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import { useCoursesAccess } from "@/lib/hooks/use-courses-access";
import type { AdminVideo, BuilderLesson, CourseDetail, CourseReadinessProblem } from "@/types/courses.types";
import { useEverTrue } from "@/lib/hooks/use-ever-true";
import { LessonVideoPlayer } from "./lesson-video-player";
import { problemsForLesson, useProblemText } from "./readiness-problems";

// The three lesson dialogs are the heaviest code of the builder (chunked upload,
// the quiz editor, the player): each is downloaded the first time it is opened.
const VideoLessonDialog = dynamic(() => import("./video-lesson-dialog").then((m) => m.VideoLessonDialog), { ssr: false });
const QuizLessonDialog = dynamic(() => import("./quiz-lesson-dialog").then((m) => m.QuizLessonDialog), { ssr: false });
const LessonSettingsDialog = dynamic(() => import("./lesson-settings-dialog").then((m) => m.LessonSettingsDialog), { ssr: false });

interface LessonsPanelProps {
  course: CourseDetail;
  /** From a refused Publish: pinned next to the lesson each is about. */
  problems: CourseReadinessProblem[];
  /** Re-reads the course (after any lesson write, so the screen shows what the server holds). */
  onChanged: () => Promise<unknown> | void;
  /** Sends EVERY lesson id in the new order. Rejects (after telling the user) when refused. */
  onReorder: (ids: number[]) => Promise<void>;
}

type Dialog =
  | { kind: "addVideo" }
  | { kind: "addQuiz" }
  | { kind: "editQuiz"; lesson: BuilderLesson }
  | { kind: "settings"; lesson: BuilderLesson }
  | { kind: "replace"; lesson: BuilderLesson }
  | null;

/**
 * The lessons in the order learners follow them, and everything HQ does to them:
 * add a video or a quiz, rename, mark required, replace a video, edit a quiz,
 * delete, reorder (drag, or the ↑ ↓ buttons for keyboard and touch). A video
 * lesson shows its player in the row, ready to play.
 *
 * Quizzes close the course: after a video is added, any quiz that now sits before
 * a video is moved to the end (the server appends the new video last, which would
 * otherwise put it after the quiz). Moving a quiz up by hand is still allowed.
 *
 * The two locks come from the server and only disable controls (the server also
 * refuses): `has_progress` ⇒ no "Replace video"; `has_attempts` ⇒ questions are
 * frozen. An archived course (`is_editable: false`) shows none of the controls.
 */
export function LessonsPanel({ course, problems, onChanged, onReorder }: LessonsPanelProps) {
  const t = useTranslations("courses.builder.lessons");
  const errorText = useCourseErrorText();
  const canEdit = course.is_editable;

  const lessons = useMemo(
    () => [...course.lessons].sort((a, b) => a.position - b.position),
    [course.lessons],
  );
  const serverIds = useMemo(() => orderedLessonIds(lessons), [lessons]);
  const serverKey = serverIds.join(",");

  // The order on screen: moves show at once and roll back if the server refuses.
  const [order, setOrder] = useState<number[]>(serverIds);
  useEffect(() => setOrder(serverIds), [serverKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [reordering, setReordering] = useState(false);

  const byId = useMemo(() => new Map(lessons.map((l) => [l.id, l])), [lessons]);
  const sameSet = order.length === serverIds.length && order.every((id) => byId.has(id));
  const shownIds = sameSet ? order : serverIds;
  const rows = shownIds.map((id) => byId.get(id)).filter((l): l is BuilderLesson => Boolean(l));

  const [dialog, setDialog] = useState<Dialog>(null);
  const videoMounted = useEverTrue(dialog?.kind === "addVideo" || dialog?.kind === "replace");
  const quizMounted = useEverTrue(dialog?.kind === "addQuiz" || dialog?.kind === "editQuiz");
  const settingsMounted = useEverTrue(dialog?.kind === "settings");
  const [removing, setRemoving] = useState<BuilderLesson | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const apply = async (next: number[]) => {
    if (reordering || sameOrder(next, shownIds)) return;
    setOrder(next);
    setReordering(true);
    try {
      await onReorder(next);
    } catch {
      setOrder(serverIds);
    } finally {
      setReordering(false);
    }
  };

  // After a video is added: put the quizzes last. `tidyFrom` is how many lessons
  // there were; the work waits for the re-read course that has more.
  const [tidyFrom, setTidyFrom] = useState<number | null>(null);
  useEffect(() => {
    if (tidyFrom === null || serverIds.length <= tidyFrom) return;
    setTidyFrom(null);
    const next = quizzesLast(lessons);
    if (!sameOrder(next, serverIds)) void apply(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tidyFrom, serverKey]);

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = shownIds.indexOf(Number(e.active.id));
    const to = shownIds.indexOf(Number(e.over.id));
    if (from < 0 || to < 0) return;
    void apply(moveItem(shownIds, from, to));
  };

  const closeDialog = () => setDialog(null);

  // Queue the lower qualities again, then read the course so the row shows the new state.
  const retryTranscode = async (lesson: BuilderLesson) => {
    try {
      await coursesService.retryTranscode(course.id, lesson.id);
    } catch (e) {
      const err = parseCourseError(e);
      toast.error(errorText(err));
      if (err.code === "NOT_FOUND" || err.code === "COURSE_ARCHIVED") await onChanged();
      return;
    }
    toast.success(t("transcode.retried"));
    await onChanged();
  };
  const refresh = () => void onChanged();

  const addButtons = canEdit && (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" onClick={() => setDialog({ kind: "addVideo" })}>
        <Plus className="me-1.5 h-3.5 w-3.5" />
        {t("addVideo")}
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={() => setDialog({ kind: "addQuiz" })}>
        <Plus className="me-1.5 h-3.5 w-3.5" />
        {t("addQuiz")}
      </Button>
    </div>
  );

  return (
    <div className="space-y-3" data-slot="lessons-panel">
      {rows.length === 0 ? (
        <CoursesEmptyState
          icon={ListChecks}
          title={t("emptyTitle")}
          body={t(canEdit ? "emptyBody" : "emptyBodyReadOnly")}
          action={addButtons || undefined}
        />
      ) : (
        <>
          {addButtons}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={shownIds} strategy={verticalListSortingStrategy}>
              <ol className="space-y-2">
                {rows.map((lesson, index) => (
                  <LessonRow
                    key={lesson.id}
                    lesson={lesson}
                    index={index}
                    total={rows.length}
                    canEdit={canEdit}
                    reorderDisabled={reordering}
                    problems={problemsForLesson(problems, lesson.id)}
                    onMove={(delta) => void apply(moveItem(shownIds, index, index + delta))}
                    onRefreshLink={() => onChanged()}
                    onEdit={() =>
                      setDialog(lesson.type === "quiz" ? { kind: "editQuiz", lesson } : { kind: "settings", lesson })
                    }
                    onReplace={() => setDialog({ kind: "replace", lesson })}
                    onRetryTranscode={() => retryTranscode(lesson)}
                    onRemove={() => setRemoving(lesson)}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        </>
      )}

      {videoMounted && (
        <VideoLessonDialog
          open={dialog?.kind === "addVideo" || dialog?.kind === "replace"}
          onClose={closeDialog}
          courseId={course.id}
          upload={course.upload}
          lesson={dialog?.kind === "replace" ? dialog.lesson : undefined}
          onSaved={() => {
            // A new video is appended after any quiz: tidy once the course is re-read.
            if (dialog?.kind === "addVideo") setTidyFrom(serverIds.length);
            refresh();
          }}
        />
      )}
      {quizMounted && (
        <QuizLessonDialog
          open={dialog?.kind === "addQuiz" || dialog?.kind === "editQuiz"}
          onClose={closeDialog}
          courseId={course.id}
          lesson={dialog?.kind === "editQuiz" ? dialog.lesson : null}
          onSaved={refresh}
        />
      )}
      {settingsMounted && (
        <LessonSettingsDialog
          open={dialog?.kind === "settings"}
          onOpenChange={(open) => !open && closeDialog()}
          courseId={course.id}
          lesson={dialog?.kind === "settings" ? dialog.lesson : null}
          onSaved={refresh}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("deleteConfirm.title")}
        description={t("deleteConfirm.description", { title: removing?.title ?? "" })}
        confirmLabel={t("deleteConfirm.confirm")}
        destructive
        onConfirm={async () => {
          if (!removing) return;
          try {
            await coursesService.deleteLesson(course.id, removing.id);
          } catch (e) {
            const err = parseCourseError(e);
            toast.error(errorText(err));
            if (err.code === "NOT_FOUND" || err.code === "COURSE_ARCHIVED") await onChanged();
            throw err;
          }
          toast.success(t("deleted"));
          await onChanged();
        }}
      />
    </div>
  );
}

/** Non-quiz lessons keep their order, quizzes follow in theirs. */
function quizzesLast(lessons: BuilderLesson[]): number[] {
  return [...lessons.filter((l) => l.type !== "quiz"), ...lessons.filter((l) => l.type === "quiz")].map((l) => l.id);
}

interface LessonRowProps {
  lesson: BuilderLesson;
  index: number;
  total: number;
  canEdit: boolean;
  reorderDisabled: boolean;
  problems: CourseReadinessProblem[];
  onMove: (delta: -1 | 1) => void;
  /** A video link expired: read the course again for a fresh one. */
  onRefreshLink: () => Promise<unknown> | void;
  onEdit: () => void;
  onReplace: () => void;
  /** Queue the video's lower qualities again; resolves once the course was re-read. */
  onRetryTranscode: () => Promise<void>;
  onRemove: () => void;
}

/**
 * Where the lower-quality copies of a video are: still being made (muted), ready (their
 * labels), or failed (red; the reason and "Try again" sit in the row's details).
 * Nothing for `none`, or when the video only has its original.
 */
function TranscodeChip({ video }: { video: AdminVideo }) {
  const t = useTranslations("courses.builder.lessons.transcode");
  const status = video.transcode_status;
  if (isTranscoding(status)) {
    return (
      <Badge variant="outline" className="h-5 gap-1 px-1.5 text-[10px] font-medium text-muted-foreground">
        <RefreshCw className="h-2.5 w-2.5 animate-spin" aria-hidden />
        {t("preparing")}
      </Badge>
    );
  }
  if (status === "failed") {
    return (
      <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium border-destructive/40 text-destructive">
        {t("failedChip")}
      </Badge>
    );
  }
  const labels = (video.qualities ?? []).map((q) => q.label).filter(Boolean);
  if (status === "completed" && labels.length > 1) {
    return (
      <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium tabular-nums text-muted-foreground" dir="ltr">
        {labels.join(" · ")}
      </Badge>
    );
  }
  return null;
}

/** One labelled fact: small caption over the value. */
function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm tabular-nums" title={value}>
        {value}
      </dd>
    </div>
  );
}

function LessonRow({
  lesson,
  index,
  total,
  canEdit,
  reorderDisabled,
  problems,
  onMove,
  onRefreshLink,
  onEdit,
  onReplace,
  onRetryTranscode,
  onRemove,
}: LessonRowProps) {
  const t = useTranslations("courses.builder.lessons");
  const locale = useLocale();
  const problemText = useProblemText();
  const { canManage } = useCoursesAccess();
  const [retrying, setRetrying] = useState(false);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: lesson.id, disabled: !canEdit || reorderDisabled });

  const Icon = lesson.type === "video" ? PlayCircle : ListChecks;
  const video = lesson.video;
  const quiz = lesson.quiz;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "rounded-xl border p-3 transition-shadow sm:p-4",
        problems.length > 0 ? "border-amber-500/40 bg-amber-500/5" : "bg-card",
        isDragging && "relative z-10 shadow-lg ring-2 ring-primary/20",
      )}
    >
      {/* Title line: handle, number, name, badges */}
      <div className="flex items-start gap-2">
        {canEdit && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            disabled={reorderDisabled}
            aria-label={t("drag", { title: lesson.title })}
            title={t("dragHint")}
            className="mt-1 cursor-grab touch-none rounded p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:cursor-grabbing disabled:opacity-50"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}
        <span
          aria-hidden
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border bg-muted/50 text-xs font-medium tabular-nums"
        >
          {index + 1}
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <p className="min-w-0 font-heading font-semibold leading-snug break-words">{lesson.title}</p>
          <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium">
            {t(lesson.type === "video" ? "typeVideo" : "typeQuiz")}
          </Badge>
          <Badge variant={lesson.is_required ? "secondary" : "outline"} className="h-5 px-1.5 text-[10px] font-medium">
            {t(lesson.is_required ? "required" : "optional")}
          </Badge>
          {video && <TranscodeChip video={video} />}
        </div>
      </div>

      {/* Body: the video (already there, press play) beside its details */}
      <div className={cn("mt-3 gap-4 md:ps-9", video && "md:grid md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]")}>
        {video && <LessonVideoPlayer video={video} title={lesson.title} onRefresh={onRefreshLink} />}

        <div className={cn("min-w-0 space-y-3", video && "mt-3 md:mt-0")}>
          <dl className={cn("grid gap-x-4 gap-y-2.5", video ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
            {video ? (
              <>
                <Fact label={t("details.duration")} value={formatDuration(video.duration_seconds) || "—"} />
                <Fact label={t("details.size")} value={formatBytes(video.size_bytes, locale) || "—"} />
                <Fact
                  label={t("details.resolution")}
                  value={video.width && video.height ? `${video.width}×${video.height}` : "—"}
                />
                <Fact label={t("details.file")} value={video.file_name} wide />
              </>
            ) : quiz ? (
              <>
                <Fact label={t("details.questions")} value={String(quiz.questions.length)} />
                <Fact label={t("details.passMark")} value={`${quiz.pass_percent}%`} />
                <Fact label={t("details.attempts")} value={String(quiz.max_attempts)} />
                <Fact label={t("details.points")} value={String(quiz.total_points)} />
              </>
            ) : (
              <p className="col-span-full text-sm text-muted-foreground">{t("noContent")}</p>
            )}
          </dl>

          {(lesson.has_progress || lesson.has_attempts) && (
            <p className="text-[11px] text-muted-foreground">{t(lesson.has_progress ? "hasProgress" : "hasAttempts")}</p>
          )}

          {video?.transcode_status === "failed" && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
            >
              <p className="min-w-0 break-words">
                <span className="font-medium">{t("transcode.failedTitle")}</span>
                {video.transcode_error ? <span dir="auto">{` ${video.transcode_error}`}</span> : null}
              </p>
              {canManage && canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 shrink-0"
                  disabled={retrying}
                  onClick={async () => {
                    setRetrying(true);
                    try {
                      await onRetryTranscode();
                    } finally {
                      setRetrying(false);
                    }
                  }}
                >
                  <RotateCw className={cn("me-1.5 h-3 w-3", retrying && "animate-spin")} aria-hidden />
                  {t("transcode.retry")}
                </Button>
              )}
            </div>
          )}

          {problems.map((problem) => (
            <p
              key={problem.problem}
              className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {problemText(problem, lesson.title)}
            </p>
          ))}
        </div>
      </div>

      {canEdit && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-1 border-t pt-3">
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={onEdit}>
            <Pencil className="me-1.5 h-3.5 w-3.5" />
            {t("edit")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            disabled={reorderDisabled || index === 0}
            onClick={() => onMove(-1)}
            aria-label={t("moveUp", { title: lesson.title })}
            title={t("moveUp", { title: lesson.title })}
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            disabled={reorderDisabled || index === total - 1}
            onClick={() => onMove(1)}
            aria-label={t("moveDown", { title: lesson.title })}
            title={t("moveDown", { title: lesson.title })}
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={t("more", { title: lesson.title })}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {lesson.type === "video" && (
                <>
                  <DropdownMenuItem disabled={Boolean(lesson.has_progress)} onSelect={onReplace}>
                    <RefreshCw className="me-2 h-3.5 w-3.5" />
                    {t(lesson.has_progress ? "replaceLocked" : "replace")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onSelect={onRemove} className="text-destructive focus:text-destructive">
                <Trash2 className="me-2 h-3.5 w-3.5" />
                {t("delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </li>
  );
}
