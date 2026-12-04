"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  MEDIA_ACCEPT_IMAGES,
  MEDIA_ACCEPT_IMAGES_AND_VIDEO,
  formatBytes,
  formatDuration,
  isVideoFile,
  readVideoDuration,
} from "@/lib/cleaning/media";
import type { CleaningMedia } from "@/types/cleaning.types";
import { FileLightbox, LocalFileTile, MediaThumbs } from "./media-thumbs";

/** Upper bound on how many files can be queued in one picker. */
export const MAX_PHOTOS = 15;

const MB = 1024 * 1024;

/**
 * Multi-file picker shared by the Complete-task form (photos AND videos) and
 * the Grade-item dialog (images only — `allowVideo` stays off there).
 *
 * Files are uploaded exactly as chosen: the server resizes photos and
 * compresses videos in the background, so nothing is transcoded here.
 *
 * What it does check up front is what would otherwise fail only AFTER a long
 * upload: a file over the server's size cap, or a video longer than the limit.
 * Both limits come from settings that may not be readable by every role — when
 * a limit is unknown (`null`) or a clip's length can't be read, the file is
 * simply allowed and the server decides. The server stays the authority.
 *
 * Object URLs are derived per file and revoked on unmount, so callers only own
 * a plain `File[]`.
 */
export function PhotoPicker({
  files,
  onChange,
  existingMedia = [],
  mediaStalled = false,
  onRetryMedia,
  required,
  disabled,
  allowVideo = false,
  maxFileMb = null,
  maxVideoSeconds = null,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  /** Already-saved attachments, shown read-only above the picker. */
  existingMedia?: CleaningMedia[];
  /** Background checks gave up while a saved attachment was still processing. */
  mediaStalled?: boolean;
  onRetryMedia?: () => void;
  required?: boolean;
  disabled?: boolean;
  /** Accept videos as well as photos. */
  allowVideo?: boolean;
  /** Server's `media_max_upload_mb`; `null` = unknown, no client pre-check. */
  maxFileMb?: number | null;
  /** Server's `media_video_max_seconds`; `null` = unknown. */
  maxVideoSeconds?: number | null;
}) {
  const t = useTranslations("cleaningChart.photoPicker");
  const inputRef = useRef<HTMLInputElement>(null);
  const urlsRef = useRef<Map<File, string>>(new Map());
  const [durations, setDurations] = useState<Map<File, number>>(new Map());
  // Which picked file is open in the full-size viewer (`null` = closed).
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  // Adding is async (a video's length is read first), so it must see the list
  // as it is NOW, not as it was when the picker was clicked.
  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  });

  const urlFor = useCallback((file: File) => {
    let url = urlsRef.current.get(file);
    if (!url) {
      url = URL.createObjectURL(file);
      urlsRef.current.set(file, url);
    }
    return url;
  }, []);

  // Revoke every object URL we handed out when the picker goes away.
  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  /** Returns how many of `incoming` were actually added. */
  const addFiles = async (incoming: FileList | File[] | null): Promise<number> => {
    const candidates = Array.from(incoming ?? []).filter((f) => f.size > 0);
    if (candidates.length === 0) return 0;

    const accepted: File[] = [];
    for (const file of candidates) {
      if (!allowVideo && isVideoFile(file)) {
        toast.error(t("videoNotAllowed", { name: file.name }));
      } else if (maxFileMb != null && file.size > maxFileMb * MB) {
        toast.error(t("tooLarge", { name: file.name, size: formatBytes(file.size), max: maxFileMb }));
      } else {
        accepted.push(file);
      }
    }

    // Read each video's length now, so a too-long clip is refused before a
    // 150 MB upload rather than rejected after it.
    const lengths = new Map<File, number>();
    await Promise.all(
      accepted.filter(isVideoFile).map(async (file) => {
        const seconds = await readVideoDuration(file);
        if (seconds != null) lengths.set(file, seconds);
      })
    );
    const allowed = accepted.filter((file) => {
      const seconds = lengths.get(file);
      if (maxVideoSeconds != null && seconds != null && seconds > maxVideoSeconds) {
        toast.error(
          t("tooLong", {
            name: file.name,
            length: formatDuration(seconds),
            max: formatDuration(maxVideoSeconds),
          })
        );
        return false;
      }
      return true;
    });
    if (allowed.length === 0) return 0;

    const current = filesRef.current;
    const room = Math.max(0, MAX_PHOTOS - current.length);
    if (allowed.length > room) {
      toast.warning(t(allowVideo ? "maxReachedFiles" : "maxReached", { max: MAX_PHOTOS }));
    }
    const added = allowed.slice(0, room);
    if (added.length === 0) return 0;

    if (lengths.size > 0) setDurations((prev) => new Map([...prev, ...lengths]));
    onChange([...current, ...added]);
    return added.length;
  };

  const removeAt = (index: number) => {
    const file = files[index];
    const url = urlsRef.current.get(file);
    if (url) {
      URL.revokeObjectURL(url);
      urlsRef.current.delete(file);
    }
    onChange(files.filter((_, i) => i !== index));
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = Array.from(e.clipboardData?.items ?? [])
      .filter((it) => it.type.startsWith("image/"))
      .map((it) => it.getAsFile())
      .filter((f): f is File => f != null);
    if (pasted.length > 0) {
      e.preventDefault();
      // Stop here so a host dialog's own dialog-wide paste listener (for
      // pasting while focus is elsewhere, e.g. the note field) doesn't also
      // fire and add the same image twice.
      e.stopPropagation();
      void addFiles(pasted).then((n) => {
        if (n > 0) toast.success(t("pasted"));
      });
    }
  };

  const atMax = files.length >= MAX_PHOTOS;
  const limitsHint =
    allowVideo && maxFileMb != null
      ? maxVideoSeconds != null
        ? t("limitsVideo", { mb: maxFileMb, length: formatDuration(maxVideoSeconds) })
        : t("limitsSize", { mb: maxFileMb })
      : null;

  return (
    <div className="space-y-2" onPaste={handlePaste}>
      {existingMedia.length > 0 && (
        <MediaThumbs media={existingMedia} stalled={mediaStalled} onRetry={onRetryMedia} />
      )}

      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((file, i) => {
            return (
              <div key={`${file.name}-${file.size}-${i}`} className="relative w-16">
                {/* Click a tile to look at the file full size before sending it. */}
                <LocalFileTile
                  file={file}
                  url={urlFor(file)}
                  durationSeconds={durations.get(file)}
                  onOpen={() => setPreviewIndex(i)}
                />
                <p className="mt-0.5 truncate text-center text-[10px] tabular-nums text-muted-foreground">
                  {formatBytes(file.size)}
                </p>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => removeAt(i)}
                  aria-label={t("remove", { name: file.name })}
                  className="absolute -end-1.5 -top-1.5 rounded-full border bg-background p-0.5 text-muted-foreground shadow-sm hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={allowVideo ? MEDIA_ACCEPT_IMAGES_AND_VIDEO : MEDIA_ACCEPT_IMAGES}
        multiple
        className="hidden"
        onChange={(e) => {
          void addFiles(e.target.files);
          // Reset so picking the same file twice still fires onChange.
          e.target.value = "";
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={disabled || atMax}
        className={cn("w-full", required && files.length === 0 && "border-dashed")}
        onClick={() => inputRef.current?.click()}
      >
        <ImagePlus className="me-2 h-4 w-4" />
        {atMax
          ? t(allowVideo ? "maxReachedFiles" : "maxReached", { max: MAX_PHOTOS })
          : files.length > 0
            ? t("addMore")
            : t(allowVideo ? "chooseMedia" : "choose")}
      </Button>

      {limitsHint && <p className="text-[11px] text-muted-foreground">{limitsHint}</p>}
      {files.length > 0 && (
        <p className="text-[11px] text-muted-foreground">{t("previewHint")}</p>
      )}

      {previewIndex != null && files[previewIndex] && (
        <FileLightbox
          files={files}
          urlFor={urlFor}
          startIndex={previewIndex}
          onClose={() => setPreviewIndex(null)}
        />
      )}
    </div>
  );
}
