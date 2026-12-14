/**
 * Media rules and helpers for announcements (client side).
 *
 * The server is the authority on sizes and types (it answers 422 with its own
 * message); these checks exist only so an obviously wrong file is refused
 * before any bytes are sent.
 */

/* ────────────────────────────────────────────────────────────────────────── */
/*  Limits (from the contract)                                                */
/* ────────────────────────────────────────────────────────────────────────── */

export const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif"] as const;
export const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;
/** Images and self-made GIFs: 10 MB max. */
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

export const VIDEO_EXTENSIONS = ["mp4", "mov", "webm"] as const;
export const VIDEO_MIME_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;

/** `accept` values for file inputs. */
export const IMAGE_ACCEPT = [
  ...IMAGE_EXTENSIONS.map((e) => `.${e}`),
  ...IMAGE_MIME_TYPES,
].join(",");
export const VIDEO_ACCEPT = [
  ...VIDEO_EXTENSIONS.map((e) => `.${e}`),
  ...VIDEO_MIME_TYPES,
].join(",");
export const MEDIA_ACCEPT = `${IMAGE_ACCEPT},${VIDEO_ACCEPT}`;

/**
 * Small chunks: on a store's slow line a 2 MB chunk still goes through well
 * inside the stall window, and a retry re-sends little. The image endpoint
 * already takes 10 MB bodies, so a 2 MB chunk is safe.
 */
export const VIDEO_CHUNK_SIZE = 2 * 1024 * 1024;
/** Chunk requests in flight at once (chunks 0…N-2; the last one goes alone). */
export const VIDEO_PARALLEL_CHUNKS = 3;
/** A video whose metadata never loads must not hold the upload back. */
export const VIDEO_METADATA_TIMEOUT_MS = 10_000;

/* ────────────────────────────────────────────────────────────────────────── */
/*  Picking the kind of a file                                                */
/* ────────────────────────────────────────────────────────────────────────── */

export type UploadKind = "image" | "gif" | "video";

export type MediaValidationCode =
  | "unsupportedType"
  | "imageTooLarge"
  | "emptyFile";

export interface MediaValidationError {
  code: MediaValidationCode;
  /** Short English sentence; the UI translates by `code`. */
  message: string;
  maxBytes?: number;
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/**
 * Which upload a file would take, or null when it is neither an allowed image
 * nor an allowed video. Goes by MIME type first and falls back to the extension
 * (browsers leave `file.type` empty for some .mov files).
 */
export function classifyFile(file: Pick<File, "name" | "type">): UploadKind | null {
  // Some systems report a generic type for .mov / .mp4 files: treat it like no type.
  const rawMime = file.type.toLowerCase();
  const mime = rawMime === "application/octet-stream" ? "" : rawMime;
  const ext = extensionOf(file.name);

  if (mime === "image/gif" || (!mime && ext === "gif")) return "gif";
  if (
    (IMAGE_MIME_TYPES as readonly string[]).includes(mime) ||
    (!mime && (IMAGE_EXTENSIONS as readonly string[]).includes(ext))
  ) {
    return "image";
  }
  if (
    (VIDEO_MIME_TYPES as readonly string[]).includes(mime) ||
    (!mime && (VIDEO_EXTENSIONS as readonly string[]).includes(ext))
  ) {
    return "video";
  }
  // A known extension with a surprising MIME type (some .mov files).
  if ((VIDEO_EXTENSIONS as readonly string[]).includes(ext) && mime.startsWith("video/")) {
    return "video";
  }
  return null;
}

/** null = fine. */
export function validateMediaFile(
  file: Pick<File, "name" | "type" | "size">,
): MediaValidationError | null {
  const kind = classifyFile(file);
  if (!kind) {
    return {
      code: "unsupportedType",
      message: "Use a JPG, PNG, WebP or GIF image, or an MP4, MOV or WebM video.",
    };
  }
  if (file.size <= 0) {
    return { code: "emptyFile", message: "That file is empty." };
  }
  if (kind !== "video" && file.size > IMAGE_MAX_BYTES) {
    return {
      code: "imageTooLarge",
      message: `Images and GIFs can be up to ${formatBytes(IMAGE_MAX_BYTES)}.`,
      maxBytes: IMAGE_MAX_BYTES,
    };
  }
  // No size limit for video here on purpose: the server owns it (2 GB, and it
  // may change). Its 422 on init says so, with its own message, before a
  // single chunk is sent.
  return null;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Video metadata                                                            */
/* ────────────────────────────────────────────────────────────────────────── */

export interface VideoMetadata {
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

export type VideoMetadataResult =
  | ({ ok: true } & VideoMetadata)
  | { ok: false; reason: "timeout" | "unreadable" | "unsupported" };

/**
 * Width, height and duration of a video file, read in the browser.
 *
 * A failure (an HEVC .mov in Chrome/Firefox, a webm with no duration, a slow
 * disk) is a WARNING for the caller, never a reason to refuse the upload: the
 * server just won't have the numbers.
 */
export function readVideoMetadata(
  file: Blob,
  timeoutMs: number = VIDEO_METADATA_TIMEOUT_MS,
): Promise<VideoMetadataResult> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || typeof URL === "undefined") {
      resolve({ ok: false, reason: "unsupported" });
      return;
    }

    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;

    const finish = (result: VideoMetadataResult) => {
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
      const width = video.videoWidth > 0 ? video.videoWidth : null;
      const height = video.videoHeight > 0 ? video.videoHeight : null;
      // At least 1: a sub-second clip would otherwise round down to 0.
      const duration = Number.isFinite(video.duration) && video.duration > 0
        ? Math.max(1, Math.round(video.duration))
        : null;
      finish({ ok: true, width, height, durationSeconds: duration });
    };
    video.onerror = () => finish({ ok: false, reason: "unreadable" });
    video.src = url;
  });
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Display helpers                                                           */
/* ────────────────────────────────────────────────────────────────────────── */

/** Only http(s) media may be put in a src. Returns null for anything else. */
export function safeMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    // No base: a relative or protocol-relative ("//host/x") address throws and
    // is rejected. Media urls from the backend are absolute, and a video is
    // played from that address directly, never through this Next server.
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** 1536 -> "1.5 KB". Binary units, one decimal from KB up. */
export function formatBytes(bytes: number, locale?: string): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const formatted =
    unit === 0
      ? String(Math.round(value))
      : new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  return `${formatted} ${units[unit]}`;
}

/** 75 -> "1:15", 3725 -> "1:02:05". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "";
  }
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Video cover photo                                                         */
/* ────────────────────────────────────────────────────────────────────────── */

const POSTER_TIMEOUT_MS = 8_000;
/** Half a second in: the very first frame is often black (a fade-in). */
const POSTER_AT_S = 0.5;
const POSTER_MAX_WIDTH = 1280;
const POSTER_QUALITY = 0.82;

/**
 * A cover photo for a video, taken on this device: the frame half a second in
 * (or the middle of a shorter clip), as a JPEG at most 1280 px wide. `null`
 * when the browser can't decode the video (an HEVC .mov in Chrome) or it takes
 * too long: a video without a cover photo is still fine.
 */
export function captureVideoPoster(file: File, timeoutMs: number = POSTER_TIMEOUT_MS): Promise<File | null> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || typeof URL === "undefined") {
      resolve(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;

    const finish = (result: File | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);

    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onerror = () => finish(null);
    video.onloadeddata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      video.currentTime = duration > 0 ? Math.min(POSTER_AT_S, duration / 2) : 0;
    };
    video.onseeked = () => {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height) return finish(null);
      const scale = Math.min(1, POSTER_MAX_WIDTH / width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const context = canvas.getContext("2d");
      if (!context) return finish(null);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          const base = file.name.replace(/\.[^.]+$/, "") || "video";
          finish(blob ? new File([blob], `${base}-poster.jpg`, { type: "image/jpeg" }) : null);
        },
        "image/jpeg",
        POSTER_QUALITY,
      );
    };
    video.src = url;
  });
}
