import { MAX_DURATION_SECONDS } from "./upload-plan";

/**
 * Reads length and size of a video in the browser (guide §6 step 0), through a
 * hidden `<video preload="metadata">`.
 *
 * Unlike announcements, a failure here STOPS the upload: the server needs
 * `duration_seconds` (1–21600) to start an upload, and a file the browser cannot
 * read is not something learners' browsers will play either.
 */

export type VideoMetaFailure = "unreadable" | "timeout" | "tooLong" | "unsupported";

export type VideoMeta =
  | { ok: true; durationSeconds: number; width: number | null; height: number | null }
  | { ok: false; reason: VideoMetaFailure };

const TIMEOUT_MS = 15_000;

/** Whole seconds, at least 1 (a 0.4 s clip is still a video). Pure so it can be tested. */
export function wholeSeconds(duration: number): number | null {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  return Math.max(1, Math.round(duration));
}

export function readVideoMeta(file: Blob, timeoutMs: number = TIMEOUT_MS): Promise<VideoMeta> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || typeof URL === "undefined") {
      resolve({ ok: false, reason: "unsupported" });
      return;
    }

    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;

    const finish = (result: VideoMeta) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };

    const timer = setTimeout(() => finish({ ok: false, reason: "timeout" }), timeoutMs);

    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      const seconds = wholeSeconds(video.duration);
      if (seconds === null) {
        finish({ ok: false, reason: "unreadable" });
        return;
      }
      if (seconds > MAX_DURATION_SECONDS) {
        finish({ ok: false, reason: "tooLong" });
        return;
      }
      finish({
        ok: true,
        durationSeconds: seconds,
        width: video.videoWidth > 0 ? video.videoWidth : null,
        height: video.videoHeight > 0 ? video.videoHeight : null,
      });
    };
    video.onerror = () => finish({ ok: false, reason: "unreadable" });
    video.src = url;
  });
}
