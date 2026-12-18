import axios from "axios";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import {
  COURSES_BASE,
  REQUEST_TIMEOUT_MS,
  authHeaders,
  getToken,
  request,
  seg,
  unwrap,
} from "@/lib/courses/http";
import { anySignal } from "@/lib/courses/retry";
import type {
  CancelUploadResult,
  ChunkResult,
  InitUploadPayload,
  InitUploadResult,
} from "@/types/courses.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Chunked MP4 upload — start → chunks → (lesson request) → cancel           */
/*                                                                            */
/*  Throws `CourseError`. The orchestration (3 parallel chunks, retries, 413  */
/*  → halve) lives in `lib/hooks/use-course-video-upload.ts`.                 */
/* ────────────────────────────────────────────────────────────────────────── */

/** A chunk request that makes no progress for this long is aborted (and retried by the caller). */
export const CHUNK_STALL_MS = 45_000;
/**
 * The chunk that completes the set is answered only after the server has joined
 * the file and checked it is a real MP4: a large file needs a longer wait.
 */
export const LAST_CHUNK_STALL_MS = 120_000;

/** Called with raw bytes sent so far and the request's total (when known). */
export type ByteProgress = (loaded: number, total: number | undefined) => void;

export const courseUploadService = {
  /**
   * `POST media/video/uploads`. The SERVER makes the uuid — never invent one.
   * `total_chunks` must hold `total_size` at the server's chunk size.
   */
  async init(payload: InitUploadPayload, signal?: AbortSignal): Promise<InitUploadResult> {
    return unwrap(
      await request<{ data: InitUploadResult }>({
        method: "POST",
        url: `${COURSES_BASE}/media/video/uploads`,
        data: payload,
        signal,
      }),
    );
  },

  /**
   * `POST media/video/uploads/{uuid}/chunks/{i}` — multipart field `chunk`.
   * Order does not matter and a resend replaces the chunk. 202 `pending`, then
   * 201 `complete` on the chunk that finishes the set.
   *
   * No fixed total timeout (a slow store line may need minutes for one chunk):
   * the request is aborted when it stops moving for `stallMs`. That abort is a
   * network failure (retryable); a `signal` abort stays a cancel (never retried).
   */
  async uploadChunk(
    uploadUuid: string,
    chunkIndex: number,
    chunk: Blob,
    options: { signal?: AbortSignal; onProgress?: ByteProgress; stallMs?: number } = {},
  ): Promise<ChunkResult> {
    const { signal, onProgress, stallMs = CHUNK_STALL_MS } = options;

    const form = new FormData();
    form.append("chunk", chunk, `${chunkIndex}.part`);

    const stall = new AbortController();
    let stalled = false;
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    const armStallTimer = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        stalled = true;
        stall.abort();
      }, stallMs);
    };

    armStallTimer();
    try {
      const res = await axios.post<{ data: ChunkResult }>(
        `${COURSES_BASE}/media/video/uploads/${seg(uploadUuid)}/chunks/${chunkIndex}`,
        form,
        {
          // Content-Type (with its boundary) is set by the browser for FormData.
          headers: authHeaders(),
          signal: anySignal([stall.signal, signal]),
          onUploadProgress: (e) => {
            armStallTimer();
            onProgress?.(e.loaded, e.total);
          },
        },
      );
      return unwrap(res.data);
    } catch (err) {
      if (stalled && axios.isCancel(err) && !signal?.aborted) {
        throw new CourseError({
          code: "TIMEOUT",
          message: "The upload stalled and was stopped.",
          networkFailure: true,
        });
      }
      throw parseCourseError(err);
    } finally {
      clearTimeout(stallTimer);
    }
  },

  /**
   * `DELETE media/video/uploads/{uuid}` — always answers 200. Call it when the
   * user cancels, when an upload fails, and before halving the chunk size.
   *
   * `keepalive` is for unmount / `pagehide`, where a normal request would be
   * cancelled by the browser: it uses `fetch` with `keepalive: true` and never throws.
   */
  async cancel(
    uploadUuid: string,
    options: { keepalive?: boolean; signal?: AbortSignal } = {},
  ): Promise<void> {
    const url = `${COURSES_BASE}/media/video/uploads/${seg(uploadUuid)}`;

    if (options.keepalive) {
      const token = getToken();
      if (!token) return;
      try {
        await fetch(url, {
          method: "DELETE",
          keepalive: true,
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        });
      } catch {
        /* the page is going away; nothing to report to */
      }
      return;
    }

    await request<{ data: CancelUploadResult }>({
      method: "DELETE",
      url,
      timeout: REQUEST_TIMEOUT_MS,
      signal: options.signal,
    });
  },
};
