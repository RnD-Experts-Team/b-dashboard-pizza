"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { courseUploadService, LAST_CHUNK_STALL_MS } from "@/lib/api/services/course-upload.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import { anySignal, withRetry } from "@/lib/courses/retry";
import {
  CHUNK_RETRIES,
  CHUNK_RETRY_STEP_MS,
  PARALLEL_CHUNKS,
  chunkCount,
  chunkRange,
  chunkSizeForLimit,
  halveChunkSize,
  refuseFile,
} from "@/lib/courses/upload-plan";
import { readVideoMeta } from "@/lib/courses/video-meta";
import type { UploadConfig } from "@/types/courses.types";

/**
 * The chunked MP4 upload of guide §6 as a small state machine:
 *
 *   idle → reading → uploading → joining → done | error      (+ cancelling)
 *
 *  0. Read length / size in the browser. Unreadable = not a playable video: STOP.
 *  1. `init` (the server makes the uuid), with the chunk size the course gave us.
 *  2. Chunks 0..N-2, three at a time, each retried 3× (0.4 / 0.8 / 1.2 s) on a
 *     network error or 5xx. Then the last chunk alone ("joining": the server joins
 *     and checks the file before it answers, which can take a while).
 *  3. A 413 — or a network error that survives the retries, because nginx's 413
 *     usually has no CORS headers — means a proxy refuses bodies this big: stop,
 *     DELETE the upload, halve the chunk size (never below the server's floor)
 *     and start again from `init`.
 *  4. Cancel, a failure, unmount and `pagehide` DELETE the upload (keepalive on
 *     the last two). `release()` says "the lesson used it": nothing to delete.
 *
 * A finished upload is only a file waiting on the server: the caller then creates
 * (or replaces) the lesson with `uploadUuid`, and may retry THAT with the same uuid.
 */

export type VideoUploadState =
  | "idle"
  | "reading"
  | "uploading"
  | "joining"
  | "cancelling"
  | "done"
  | "error";

/** Why an upload did not finish. The UI words it by `kind`. */
export type UploadIssue =
  | { kind: "empty" | "notMp4" | "unreadable" | "tooLong" | "timeout" | "tooBig" }
  /** The server looked at the bytes and refused (`reason`: `not_mp4` | `size_mismatch`); it already deleted them. */
  | { kind: "invalid"; reason: string | null }
  | { kind: "failed"; error: CourseError };

export interface UploadedVideo {
  uploadUuid: string;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number;
  width: number | null;
  height: number | null;
}

export interface VideoUploadProgress {
  loaded: number;
  total: number;
  /** 0..100, held at 99 until the server has answered the last chunk. */
  percent: number;
  bytesPerSecond: number | null;
  /** The chunk size in use (it shrinks after a 413). */
  chunkSize: number;
}

const ZERO: VideoUploadProgress = { loaded: 0, total: 0, percent: 0, bytesPerSecond: null, chunkSize: 0 };
const EMIT_MS = 100;
const SPEED_WINDOW_MS = 3_000;

const retryable = (err: unknown, signal?: AbortSignal | null) =>
  !signal?.aborted && err instanceof CourseError && err.retryable;

/** A 413, or "no answer" while the browser says it is online. */
function looksLikeBodyTooLarge(err: CourseError): boolean {
  if (err.code === "PAYLOAD_TOO_LARGE") return true;
  const online = typeof navigator === "undefined" || navigator.onLine !== false;
  return online && err.networkFailure && err.code !== "TIMEOUT";
}

class Shrink extends Error {
  constructor() {
    super("chunk too large");
    this.name = "Shrink";
  }
}

interface Run {
  controller: AbortController;
  cancelled: boolean;
  promise: Promise<unknown>;
}

function createTracker(total: number, emit: (p: Omit<VideoUploadProgress, "chunkSize">) => void) {
  const bytes = new Map<number, number>();
  const samples: Array<{ t: number; loaded: number }> = [];
  let lastEmit = 0;

  const snapshot = (finished = false) => {
    let loaded = 0;
    for (const v of bytes.values()) loaded += v;
    loaded = Math.min(loaded, total);
    const now = Date.now();
    samples.push({ t: now, loaded });
    while (samples.length > 2 && now - samples[0].t > SPEED_WINDOW_MS) samples.shift();
    const first = samples[0];
    const dt = now - first.t;
    const bytesPerSecond = dt >= 500 && loaded > first.loaded ? ((loaded - first.loaded) * 1000) / dt : null;
    const raw = total > 0 ? Math.floor((loaded / total) * 100) : 0;
    return { loaded, total, percent: finished ? 100 : Math.min(99, raw), bytesPerSecond };
  };
  const maybeEmit = (force = false) => {
    const now = Date.now();
    if (!force && now - lastEmit < EMIT_MS) return;
    lastEmit = now;
    emit(snapshot());
  };

  return {
    report(key: number, loaded: number) {
      bytes.set(key, loaded);
      maybeEmit();
    },
    reset(key: number) {
      bytes.set(key, 0);
      maybeEmit(true);
    },
    complete(key: number, size: number) {
      bytes.set(key, size);
      maybeEmit(true);
    },
    clear() {
      bytes.clear();
      samples.length = 0;
      maybeEmit(true);
    },
    finish() {
      lastEmit = Date.now();
      emit(snapshot(true));
    },
  };
}

export function useCourseVideoUpload(config: UploadConfig) {
  const [state, setState] = useState<VideoUploadState>("idle");
  const [progress, setProgress] = useState<VideoUploadProgress>(ZERO);
  const [video, setVideo] = useState<UploadedVideo | null>(null);
  const [issue, setIssue] = useState<UploadIssue | null>(null);

  const mounted = useRef(false);
  const runRef = useRef<Run | null>(null);
  /** The server's uuid while it holds a file that no lesson has used (yet). */
  const uuidRef = useRef<string | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  const toIdle = useCallback(() => {
    setState("idle");
    setProgress(ZERO);
    setVideo(null);
    setIssue(null);
  }, []);

  const deleteUpload = useCallback(async () => {
    const uuid = uuidRef.current;
    if (!uuid) return;
    uuidRef.current = null;
    try {
      await courseUploadService.cancel(uuid);
    } catch {
      /* best effort: the server drops abandoned uploads after 24 h */
    }
  }, []);

  /** Chunks 0..N-2 through a pool of workers, then the last one alone. Throws `Shrink` on a 413. */
  const sendChunks = useCallback(
    async (
      file: File,
      uuid: string,
      total: number,
      chunkSize: number,
      run: Run,
      tracker: ReturnType<typeof createTracker>,
      live: (fn: () => void) => void,
    ): Promise<void> => {
      const last = total - 1;
      const blobOf = (i: number) => {
        const [start, end] = chunkRange(i, file.size, chunkSize);
        return file.slice(start, end);
      };
      const send = (index: number, signal: AbortSignal, stallMs?: number) => {
        const blob = blobOf(index);
        return withRetry(
          () => {
            tracker.reset(index);
            return courseUploadService.uploadChunk(uuid, index, blob, {
              signal,
              stallMs,
              onProgress: (loaded) => tracker.report(index, Math.min(loaded, blob.size)),
            });
          },
          {
            signal,
            maxAttempts: CHUNK_RETRIES + 1,
            shouldRetry: retryable,
            delayMs: (_e, attempt) => attempt * CHUNK_RETRY_STEP_MS,
          },
        ).then((answer) => {
          tracker.complete(index, blob.size);
          return answer;
        });
      };

      const pool: { failure: CourseError | null } = { failure: null };
      const poolAbort = new AbortController();
      const poolSignal = anySignal([run.controller.signal, poolAbort.signal]);
      let next = 0;
      const worker = async () => {
        while (!pool.failure) {
          const index = next++;
          if (index >= last) return;
          try {
            await send(index, poolSignal);
          } catch (e) {
            if (!pool.failure) {
              pool.failure = parseCourseError(e);
              poolAbort.abort();
            }
            return;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL_CHUNKS, last) }, worker));
      if (run.controller.signal.aborted) throw new CourseError({ code: "CANCELLED", message: "Cancelled." });
      if (pool.failure) {
        if (looksLikeBodyTooLarge(pool.failure)) throw new Shrink();
        throw pool.failure;
      }

      live(() => setState("joining"));
      try {
        const answer = await send(last, run.controller.signal, LAST_CHUNK_STALL_MS);
        if (answer.status !== "complete") {
          throw new CourseError({
            code: "VIDEO_UPLOAD_INCOMPLETE",
            message: "The server has not finished joining the video.",
          });
        }
      } catch (e) {
        const err = parseCourseError(e);
        if (err.code !== "CANCELLED" && looksLikeBodyTooLarge(err)) throw new Shrink();
        throw err;
      }
    },
    [],
  );

  const run = useCallback(
    async (file: File, r: Run): Promise<UploadedVideo> => {
      const live = (fn: () => void) => {
        if (mounted.current && runRef.current === r && !r.cancelled) fn();
      };

      const refusal = refuseFile(file);
      if (refusal) throw refusal === "empty" ? ({ kind: "empty" } as UploadIssue) : ({ kind: "notMp4" } as UploadIssue);

      live(() => setState("reading"));
      const meta = await readVideoMeta(file);
      if (!meta.ok) {
        throw { kind: meta.reason === "tooLong" ? "tooLong" : meta.reason === "timeout" ? "timeout" : "unreadable" } as UploadIssue;
      }

      let minChunk = configRef.current.min_chunk_bytes;
      let chunkSize = chunkSizeForLimit(file.size, configRef.current.chunk_size_bytes, configRef.current.max_chunks);

      for (;;) {
        const total = chunkCount(file.size, chunkSize);
        const tracker = createTracker(file.size, (p) => live(() => setProgress({ ...p, chunkSize })));
        live(() => {
          setState("uploading");
          setProgress({ ...ZERO, total: file.size, chunkSize });
        });

        const init = await withRetry(
          () =>
            courseUploadService.init(
              {
                total_chunks: total,
                total_size: file.size,
                file_name: file.name,
                duration_seconds: meta.durationSeconds,
                ...(meta.width ? { width: meta.width } : {}),
                ...(meta.height ? { height: meta.height } : {}),
              },
              r.controller.signal,
            ),
          { signal: r.controller.signal, maxAttempts: 3, shouldRetry: retryable },
        ).catch((e) => {
          throw parseCourseError(e);
        });
        uuidRef.current = init.upload_uuid;
        if (init.min_chunk_bytes) minChunk = init.min_chunk_bytes;
        tracker.clear();

        try {
          await sendChunks(file, init.upload_uuid, total, chunkSize, r, tracker, live);
        } catch (e) {
          if (e instanceof Shrink) {
            // A proxy on the way refuses bodies this big: forget this upload, go smaller.
            await deleteUpload();
            const smaller = halveChunkSize(chunkSize, minChunk);
            if (smaller === null) throw { kind: "tooBig" } as UploadIssue;
            chunkSize = smaller;
            continue;
          }
          throw e;
        }

        tracker.finish();
        return {
          uploadUuid: init.upload_uuid,
          fileName: file.name,
          sizeBytes: file.size,
          durationSeconds: meta.durationSeconds,
          width: meta.width,
          height: meta.height,
        };
      }
    },
    [deleteUpload, sendChunks],
  );

  const cancel = useCallback(async () => {
    const r = runRef.current;
    if (!r) {
      // Nothing running; a finished-but-unused upload is still on the server.
      await deleteUpload();
      if (mounted.current) toIdle();
      return;
    }
    r.cancelled = true;
    if (mounted.current) setState("cancelling");
    r.controller.abort();
    await Promise.allSettled([r.promise]);
    await deleteUpload();
    if (runRef.current === r) runRef.current = null;
    if (mounted.current) toIdle();
  }, [deleteUpload, toIdle]);

  const start = useCallback(
    async (file: File): Promise<UploadedVideo | null> => {
      if (runRef.current || uuidRef.current) await cancel();

      const r: Run = { controller: new AbortController(), cancelled: false, promise: Promise.resolve() };
      runRef.current = r;
      setProgress({ ...ZERO, total: file.size });
      setVideo(null);
      setIssue(null);
      setState("reading");

      const work = (async (): Promise<UploadedVideo | null> => {
        try {
          const done = await run(file, r);
          if (r.cancelled) return null;
          if (mounted.current && runRef.current === r) {
            setVideo(done);
            setState("done");
          }
          return done;
        } catch (e) {
          if (r.cancelled) return null;
          let found: UploadIssue;
          if (e && typeof e === "object" && "kind" in e) {
            found = e as UploadIssue;
          } else {
            const err = parseCourseError(e);
            if (err.code === "CANCELLED") return null;
            found =
              err.code === "VIDEO_UPLOAD_INVALID"
                ? { kind: "invalid", reason: err.reason }
                : { kind: "failed", error: err };
            // The server already dropped an invalid file; anything else we clean up.
            if (err.code === "VIDEO_UPLOAD_INVALID") uuidRef.current = null;
          }
          await deleteUpload();
          if (mounted.current && runRef.current === r) {
            setIssue(found);
            setState("error");
          }
          return null;
        } finally {
          if (runRef.current === r && !r.cancelled) runRef.current = null;
        }
      })();
      r.promise = work;
      return work;
    },
    [cancel, deleteUpload, run],
  );

  /** The lesson used the upload: from now on there is nothing for us to delete. */
  const release = useCallback(() => {
    uuidRef.current = null;
  }, []);

  const reset = useCallback(() => {
    void cancel();
  }, [cancel]);

  // Unmount and page leave: stop, and tell the server (keepalive: the page may be going away).
  useEffect(() => {
    mounted.current = true;
    const abandon = () => {
      const r = runRef.current;
      if (r) {
        r.cancelled = true;
        r.controller.abort();
        runRef.current = null;
      }
      const uuid = uuidRef.current;
      if (uuid) {
        uuidRef.current = null;
        void courseUploadService.cancel(uuid, { keepalive: true });
      }
    };
    const onPageHide = () => {
      abandon();
      if (mounted.current) toIdle();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", onPageHide);
      abandon();
    };
  }, [toIdle]);

  return {
    state,
    progress,
    video,
    issue,
    /** Reading, sending, joining or cancelling: leaving now would lose work. */
    isBusy: state === "reading" || state === "uploading" || state === "joining" || state === "cancelling",
    start,
    cancel,
    reset,
    release,
  };
}
