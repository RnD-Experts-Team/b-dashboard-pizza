import type { ApiCleaningMedia, CleaningMedia } from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Proof media helpers (pure, no React).                                    */
/*                                                                            */
/*  Screens are built against `media[]` — it says whether to draw an <img>    */
/*  or a <video>, whether the file is still being compressed, and whether it  */
/*  has been archived. The legacy `photos[]` URL list is only read here, as a */
/*  fallback, so an older backend can't blank a screen.                       */
/* ────────────────────────────────────────────────────────────────────────── */

/*
 * Resolve a media path from the API into a loadable URL.
 * Relative `/storage/...` paths are routed through the same-origin
 * `/cleaning-storage/...` rewrite (see next.config.ts) so they stay same-origin
 * — which also keeps <video> inside the CSP's `media-src 'self'`.
 */
export function resolvePhotoUrl(path: string): string {
  if (!path) return path;
  // Already loadable as is: absolute, or a local object/data URL.
  if (/^(https?:\/\/|blob:|data:)/i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  // `/storage/cleaning/x.jpg` → `/cleaning-storage/cleaning/x.jpg`
  if (normalized.startsWith("/storage/")) {
    return normalized.replace(/^\/storage\//, "/cleaning-storage/");
  }
  return `/cleaning-storage${normalized}`;
}

/** Browsers' own picker filter. The server enforces the exact MIME list. */
export const MEDIA_ACCEPT_IMAGES = "image/*";
export const MEDIA_ACCEPT_IMAGES_AND_VIDEO = "image/*,video/*";

const VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|webm|mkv|3gp|3gpp)$/i;

export function isVideoUrl(url: string): boolean {
  return VIDEO_EXTENSIONS.test(url.split("?")[0] ?? "");
}

/** `file.type` is empty for some containers (e.g. .mkv on Windows) — fall back to the name. */
export function isVideoFile(file: File): boolean {
  return file.type.startsWith("video/") || (!file.type && VIDEO_EXTENSIONS.test(file.name));
}

export function transformMedia(raw: ApiCleaningMedia): CleaningMedia {
  return {
    id: raw.id,
    kind: raw.kind,
    status: raw.status ?? "ready",
    url: raw.url ?? null,
    thumbnailUrl: raw.thumbnail_url ?? null,
    mime: raw.mime ?? null,
    sizeBytes: raw.size_bytes ?? null,
    durationSeconds: raw.duration_seconds ?? null,
    width: raw.width ?? null,
    height: raw.height ?? null,
    archived: raw.archived ?? false,
  };
}

/** Old backend (no `media` field): every legacy URL is a finished attachment. */
export function mediaFromPhotos(photos: string[] | undefined | null): CleaningMedia[] {
  return (photos ?? []).map((url, i) => ({
    // Negative so a synthetic id can never collide with a real one.
    id: -(i + 1),
    kind: isVideoUrl(url) ? "video" : "image",
    status: "ready",
    url,
    thumbnailUrl: null,
    mime: null,
    sizeBytes: null,
    durationSeconds: null,
    width: null,
    height: null,
    archived: false,
  }));
}

/**
 * Prefer the server's `media[]` whenever it is present (even empty — then the
 * attachment list really is empty); read `photos[]` only when the field is
 * absent altogether.
 */
export function resolveMedia(
  media: ApiCleaningMedia[] | undefined | null,
  photos: string[] | undefined | null
): CleaningMedia[] {
  return Array.isArray(media) ? media.map(transformMedia) : mediaFromPhotos(photos);
}

/** True while any attachment is still being compressed — keep refetching. */
export function needsPolling(media: CleaningMedia[]): boolean {
  return media.some((m) => m.status === "pending" || m.status === "processing");
}

/**
 * The ids of every attachment still being compressed, across any number of
 * lists (rows of a table, entries of a history) — what the polling hook is
 * given instead of a bare boolean, so it can remember how long each one waited.
 */
export function processingIds(...lists: Array<CleaningMedia[] | undefined | null>): number[] {
  const ids: number[] = [];
  for (const list of lists) {
    for (const m of list ?? []) {
      if (isProcessing(m) && !ids.includes(m.id)) ids.push(m.id);
    }
  }
  return ids;
}

/** Compression hasn't finished: the file is safely stored but not ready to show. */
export function isProcessing(media: CleaningMedia): boolean {
  return media.status === "pending" || media.status === "processing";
}

/**
 * An attachment that is still being optimised but whose original is already
 * saved: show THAT instead of an empty spinner, so a reviewer is never made to
 * wait for the shrink just to see what was uploaded. This matters most for a
 * video — compression can take minutes, or never finish if the server's worker
 * is down, and the proof must still be reviewable meanwhile.
 *
 * The handover's rule is "never render a BROKEN <video>", and that still holds:
 * the tile and the viewer both fall back to the calm "processing" state by
 * themselves when the original can't be loaded or decoded (a file still being
 * swapped, an HEVC .mov this browser can't play).
 */
export function isOriginalPreview(media: CleaningMedia): boolean {
  return isProcessing(media) && Boolean(media.url);
}

/**
 * A short "0:59 · 10.6 MB" line for a tile that has nothing to draw yet, so a
 * waiting video still tells the reviewer which file it is.
 */
export function mediaSummary(media: CleaningMedia): string {
  const parts = [
    media.kind === "video" ? formatDuration(media.durationSeconds) : "",
    formatBytes(media.sizeBytes),
  ].filter(Boolean);
  return parts.join(" · ");
}

/**
 * Can the viewer open this attachment?
 *
 *  - `pending`/`processing` → only when the original is already saved (see
 *    `isOriginalPreview`); otherwise a calm "processing" tile.
 *  - `failed` → YES: compression failed but `url` is still a usable original.
 *  - `archived` → only if a poster/thumbnail survived the sweep.
 */
export function isViewable(media: CleaningMedia): boolean {
  if (isProcessing(media)) return isOriginalPreview(media);
  if (media.archived) return Boolean(media.thumbnailUrl ?? media.url);
  return Boolean(media.url);
}

/** Should the viewer draw a <video>? (An archived video has no video left.) */
export function isPlayableVideo(media: CleaningMedia): boolean {
  return media.kind === "video" && !media.archived && Boolean(media.url);
}

/** The still image to show for an attachment — null when there is none. */
export function posterUrl(media: CleaningMedia): string | null {
  if (media.archived) return media.thumbnailUrl ?? media.url;
  if (media.kind === "video") return media.thumbnailUrl;
  return media.url;
}

/**
 * A video with no poster image (still being compressed, or the server made
 * none) can still show its FIRST FRAME, read from the file itself — so the tile
 * is a picture, not an anonymous icon. `null` when there is no playable file.
 */
export function videoFrameSource(media: CleaningMedia): string | null {
  if (media.kind !== "video" || media.archived || !media.url) return null;
  if (posterUrl(media)) return null;
  return resolvePhotoUrl(media.url);
}

/**
 * A video file's length in seconds, read from its metadata in the browser — or
 * `null` when it can't be read (codec the browser can't decode, e.g. HEVC .mov
 * on some desktops, or a stream with no fixed length). `null` means "let the
 * server decide", never "reject".
 */
export function readVideoDuration(file: File, timeoutMs = 4000): Promise<number | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    timer = setTimeout(() => finish(null), timeoutMs);
    video.preload = "metadata";
    video.onloadedmetadata = () =>
      finish(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null);
    video.onerror = () => finish(null);
    video.src = url;
  });
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** `75` → `"1:15"` (a video's length). */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "";
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
