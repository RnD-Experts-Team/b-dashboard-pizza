"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentUploadResult } from "@/types/announcement.types";
import { announcementMediaService } from "@/lib/api/services/announcement-media.service";
import {
  makeClientError,
  parseAnnouncementError,
  type AnnouncementError,
} from "@/lib/announcements/errors";
import { validateDocumentFile } from "@/lib/announcements/attachments";
import { isRetryableBeforeProcessing, withRetry } from "@/lib/announcements/retry";

/**
 * Uploads of the files attached to an announcement (pdf / Word / Excel), any
 * number at once. Every file is its own row with its own progress and error.
 *
 *   uploading -> (row removed, `onUploaded` called) | error
 *
 * A file is checked in the browser first (extension, size). The upload is one
 * request, retried only before the server could have processed it (429 / 503),
 * like the image upload. A row in `error` stays until it is retried or dismissed;
 * `cancel` aborts a running upload and removes the row.
 */

const MAX_ATTEMPTS = 3;
const PERCENT = 100;
/** Held below 100 until the server has answered. */
const MAX_PERCENT_BEFORE_ANSWER = 99;

export interface AttachmentUploadRow {
  key: string;
  name: string;
  size: number;
  /** 0..99 while uploading. */
  percent: number;
  state: "uploading" | "error";
  error: AnnouncementError | null;
}

export interface UseAttachmentUploadsResult {
  rows: AttachmentUploadRow[];
  /** True while at least one file is uploading. */
  isBusy: boolean;
  add: (files: File[]) => void;
  /** Try a failed file again. */
  retry: (key: string) => void;
  /** Abort a running upload, or dismiss a failed one. */
  cancel: (key: string) => void;
}

interface Job {
  file: File;
  controller: AbortController | null;
}

function clientRefusal(file: File): AnnouncementError | null {
  const refusal = validateDocumentFile(file);
  if (!refusal) return null;
  if (refusal.code === "unsupportedType") {
    return makeClientError("validation", "Use a PDF, Word, Excel or CSV file.", {
      code: "DOCUMENT_UNSUPPORTED_TYPE",
    });
  }
  if (refusal.code === "tooLarge") {
    return makeClientError("tooLarge", "That file is too large.", { code: "DOCUMENT_TOO_LARGE" });
  }
  return makeClientError("validation", "That file is empty.", { code: "EMPTY_FILE" });
}

export function useAttachmentUploads(
  onUploaded: (result: DocumentUploadResult, file: File) => void,
): UseAttachmentUploadsResult {
  const [rows, setRows] = useState<AttachmentUploadRow[]>([]);
  const jobs = useRef(new Map<string, Job>());
  const counter = useRef(0);
  const mounted = useRef(false);

  const onUploadedRef = useRef(onUploaded);
  useEffect(() => {
    onUploadedRef.current = onUploaded;
  }, [onUploaded]);

  const patch = useCallback((key: string, change: Partial<AttachmentUploadRow>) => {
    if (!mounted.current) return;
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...change } : r)));
  }, []);

  const drop = useCallback((key: string) => {
    jobs.current.delete(key);
    if (mounted.current) setRows((current) => current.filter((r) => r.key !== key));
  }, []);

  const run = useCallback(
    async (key: string) => {
      const job = jobs.current.get(key);
      if (!job) return;
      const controller = new AbortController();
      job.controller = controller;
      patch(key, { state: "uploading", percent: 0, error: null });

      try {
        const result = await withRetry(
          () =>
            announcementMediaService.uploadDocument(job.file, {
              signal: controller.signal,
              onProgress: (loaded, total) => {
                const size = total ?? job.file.size;
                const percent = size > 0 ? Math.floor((loaded / size) * PERCENT) : 0;
                patch(key, { percent: Math.min(MAX_PERCENT_BEFORE_ANSWER, percent) });
              },
            }),
          { signal: controller.signal, maxAttempts: MAX_ATTEMPTS, shouldRetry: isRetryableBeforeProcessing },
        );
        if (controller.signal.aborted) return;
        if (!result.path) {
          throw makeClientError(
            "server",
            "The server accepted the file but did not return a path for it. Please try again.",
            { code: "MISSING_MEDIA_PATH" },
          );
        }
        // Hand the file over first, so it never disappears from the screen in between.
        onUploadedRef.current(result, job.file);
        drop(key);
      } catch (err) {
        const parsed = parseAnnouncementError(err);
        // A cancel is not a failure to report (the row is already gone).
        if (parsed.kind === "cancelled" || controller.signal.aborted) return;
        patch(key, { state: "error", error: parsed });
      }
    },
    [drop, patch],
  );

  const add = useCallback(
    (files: File[]) => {
      const added: AttachmentUploadRow[] = [];
      const toStart: string[] = [];
      for (const file of files) {
        const key = `up${++counter.current}`;
        jobs.current.set(key, { file, controller: null });
        const refusal = clientRefusal(file);
        added.push({
          key,
          name: file.name,
          size: file.size,
          percent: 0,
          state: refusal ? "error" : "uploading",
          error: refusal,
        });
        if (!refusal) toStart.push(key);
      }
      if (added.length === 0) return;
      setRows((current) => [...current, ...added]);
      toStart.forEach((key) => void run(key));
    },
    [run],
  );

  const retry = useCallback(
    (key: string) => {
      const job = jobs.current.get(key);
      if (!job) return;
      const refusal = clientRefusal(job.file);
      if (refusal) {
        patch(key, { state: "error", error: refusal });
        return;
      }
      void run(key);
    },
    [patch, run],
  );

  const cancel = useCallback(
    (key: string) => {
      jobs.current.get(key)?.controller?.abort();
      drop(key);
    },
    [drop],
  );

  useEffect(() => {
    mounted.current = true;
    const running = jobs.current;
    return () => {
      mounted.current = false;
      running.forEach((job) => job.controller?.abort());
      running.clear();
    };
  }, []);

  return {
    rows,
    isBusy: rows.some((r) => r.state === "uploading"),
    add,
    retry,
    cancel,
  };
}
