"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckCircle2, Loader2, UploadCloud } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DialogShell, Field, FormError } from "@/components/workbooks/dialog-shell";
import { coursesService } from "@/lib/api/services/courses.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import { formatBytes, formatDuration } from "@/lib/courses/format";
import { withRetry } from "@/lib/courses/retry";
import { titleFromFileName } from "@/lib/courses/upload-plan";
import { useCourseVideoUpload, type UploadIssue } from "@/lib/hooks/use-course-video-upload";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import type { BuilderLesson, UploadConfig } from "@/types/courses.types";
import { VideoUploadCard } from "./video-upload-card";

const TITLE_MAX = 200;

interface VideoLessonDialogProps {
  open: boolean;
  onClose: () => void;
  courseId: number;
  upload: UploadConfig;
  /** Set to REPLACE this lesson's video; leave out to add a new video lesson. */
  lesson?: BuilderLesson;
  /** The lesson was written: the builder re-reads the course. */
  onSaved: () => void;
}

/**
 * Adds a video lesson, or replaces the video of one. The body (and with it the
 * upload hook) only exists while the dialog is open, so closing it for any
 * reason cancels a running upload and deletes the half-sent file.
 */
export function VideoLessonDialog({ open, ...rest }: VideoLessonDialogProps) {
  if (!open) return null;
  return <VideoLessonDialogBody {...rest} />;
}

function VideoLessonDialogBody({ onClose, courseId, upload: config, lesson, onSaved }: Omit<VideoLessonDialogProps, "open">) {
  const t = useTranslations("courses.builder.video");
  const locale = useLocale();
  const errorText = useCourseErrorText();
  const titleId = useId();
  const replacing = Boolean(lesson);

  const uploader = useCourseVideoUpload(config);
  const { state, progress, video, issue, isBusy } = uploader;

  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [required, setRequired] = useState(true);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pickedName, setPickedName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // The file name is a fair first title until the author types their own.
  useEffect(() => {
    if (!replacing && video && !titleTouched) setTitle(titleFromFileName(video.fileName));
  }, [video, titleTouched, replacing]);

  const pick = (file: File | undefined) => {
    if (!file || saving) return;
    setFormError(null);
    setPickedName(file.name);
    void uploader.start(file);
  };

  const close = async () => {
    if (saving) return;
    await uploader.cancel();
    onClose();
  };

  const save = async () => {
    if (!video || saving) return;
    setFormError(null);
    setTitleError(null);
    if (!replacing) {
      const trimmed = title.trim();
      if (!trimmed) return setTitleError(t("titleRequired"));
      if (trimmed.length > TITLE_MAX) return setTitleError(t("titleTooLong", { max: TITLE_MAX }));
    }

    setSaving(true);
    let attempts = 0;
    try {
      // The upload is kept on the server, so a lesson request that fails on the
      // network or with a 5xx is simply sent again with the same uuid.
      await withRetry(
        () => {
          attempts++;
          return replacing
            ? coursesService.updateLesson(courseId, lesson!.id, { upload_uuid: video.uploadUuid })
            : coursesService.addLesson(courseId, {
                type: "video",
                title: title.trim(),
                is_required: required,
                upload_uuid: video.uploadUuid,
              });
        },
        {
          maxAttempts: 3,
          shouldRetry: (e) => e instanceof CourseError && e.retryable,
          delayMs: (_e, attempt) => attempt * 800,
        },
      );
      uploader.release();
      toast.success(t(replacing ? "replaced" : "added"));
      onSaved();
      onClose();
    } catch (e) {
      const err = parseCourseError(e);
      // A reply lost on the way: the first request may have worked, and the uuid is used up.
      if (err.code === "VIDEO_UPLOAD_NOT_FOUND" && attempts > 1) {
        uploader.release();
        toast.success(t(replacing ? "replaced" : "added"));
        onSaved();
        onClose();
        return;
      }
      if (err.code === "VALIDATION" && err.fieldErrors.title) {
        setTitleError(err.fieldErrors.title);
      } else {
        setFormError(errorText(err));
      }
      if (err.code === "VIDEO_UPLOAD_NOT_FOUND" || err.code === "VIDEO_UPLOAD_INCOMPLETE") {
        // The file is gone from the server: it has to be sent again.
        uploader.reset();
      }
      if (err.code === "LESSON_HAS_PROGRESS" || err.code === "COURSE_ARCHIVED") onSaved();
    } finally {
      setSaving(false);
    }
  };

  const canSave = state === "done" && !saving && (replacing || title.trim().length > 0);
  const shrunk = progress.chunkSize > 0 && progress.chunkSize < config.chunk_size_bytes;
  const showDropzone = state === "idle" || state === "error";

  return (
    <Dialog open onOpenChange={(next) => !next && void close()}>
      <DialogShell
        title={t(replacing ? "replaceTitle" : "addTitle")}
        description={t(replacing ? "replaceDescription" : "addDescription")}
        busy={isBusy || saving}
        footer={
          <>
            <Button type="button" variant="outline" disabled={saving} onClick={() => void close()}>
              {t("cancel")}
            </Button>
            <Button type="button" disabled={!canSave} onClick={() => void save()}>
              {saving && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {t(replacing ? "submitReplace" : "submitAdd")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormError message={formError} />

          {replacing && lesson?.video && (
            <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              {t("current", { name: lesson.video.file_name, size: formatBytes(lesson.video.size_bytes, locale) })}
            </p>
          )}

          {!replacing && (
            <>
              <Field label={t("fieldTitle")} htmlFor={titleId} required error={titleError}>
                <Input
                  id={titleId}
                  dir="auto"
                  value={title}
                  maxLength={TITLE_MAX + 50}
                  disabled={saving}
                  placeholder={t("titlePlaceholder")}
                  aria-invalid={Boolean(titleError)}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setTitleTouched(true);
                  }}
                />
              </Field>
              <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t("requiredLabel")}</p>
                  <p className="text-xs text-muted-foreground">{t("requiredHint")}</p>
                </div>
                <Switch checked={required} onCheckedChange={setRequired} disabled={saving} aria-label={t("requiredLabel")} />
              </div>
            </>
          )}

          <Field label={t("fieldVideo")} required={replacing}>
            {showDropzone && (
              <div className="space-y-2">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => inputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      inputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    pick(e.dataTransfer.files[0]);
                  }}
                  className={cn(
                    "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-3 py-8 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                    dragging ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40",
                  )}
                >
                  <UploadCloud className="h-6 w-6 text-muted-foreground" aria-hidden />
                  <p className="text-xs font-medium">{t(state === "error" ? "dropAnother" : "drop")}</p>
                  <p className="text-[11px] text-muted-foreground">{t("limits")}</p>
                </div>
                {issue && <IssueMessage issue={issue} />}
              </div>
            )}

            {(state === "reading" || state === "uploading" || state === "joining" || state === "cancelling") && (
              <VideoUploadCard
                phase={state}
                fileName={video?.fileName ?? pickedName}
                progress={progress}
                shrunk={shrunk}
                onCancel={() => void uploader.cancel()}
              />
            )}

            {state === "done" && video && (
              <div className="flex items-start gap-2 rounded-lg border p-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{video.fileName}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {[
                      t("uploaded"),
                      formatBytes(video.sizeBytes, locale),
                      formatDuration(video.durationSeconds),
                      video.width && video.height ? `${video.width}×${video.height}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0 px-2"
                  disabled={saving}
                  onClick={() => uploader.reset()}
                >
                  {t("chooseAnother")}
                </Button>
              </div>
            )}

            <input
              ref={inputRef}
              type="file"
              accept="video/mp4,.mp4"
              className="hidden"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </Field>
        </div>
      </DialogShell>
    </Dialog>
  );
}

function IssueMessage({ issue }: { issue: UploadIssue }) {
  const t = useTranslations("courses.builder.video.issues");
  const errorText = useCourseErrorText();
  const text =
    issue.kind === "failed"
      ? errorText(issue.error)
      : issue.kind === "invalid"
        ? t(issue.reason === "size_mismatch" ? "invalidSize" : "invalidType")
        : t(issue.kind);
  return (
    <p role="alert" className="text-[11px] text-destructive animate-in fade-in-0">
      {text}
    </p>
  );
}
