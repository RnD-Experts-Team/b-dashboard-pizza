/**
 * Chunk arithmetic for the course video upload (guide §6). Pure, no React.
 *
 * The SERVER sets the chunk size (`upload.chunk_size_bytes` on the course,
 * echoed by init). The browser only ever makes it SMALLER: a `413` (or a network
 * error that survives the retries, because nginx's 413 usually carries no CORS
 * headers) means a proxy in the path refuses bodies that big, so the upload is
 * cancelled and restarted with half the size, never below `min_chunk_bytes`.
 */

/** Chunks sent at the same time (the last one always goes alone, see the hook). */
export const PARALLEL_CHUNKS = 3;
/** A failed chunk is sent again this many times… */
export const CHUNK_RETRIES = 3;
/** …waiting 0.4 s, 0.8 s, 1.2 s. */
export const CHUNK_RETRY_STEP_MS = 400;
/** The server's own ceiling on a lesson video's length (6 h). */
export const MAX_DURATION_SECONDS = 21_600;

export function chunkCount(totalSize: number, chunkSize: number): number {
  if (totalSize <= 0 || chunkSize <= 0) return 0;
  return Math.ceil(totalSize / chunkSize);
}

/** The smallest chunk size that keeps the file within `maxChunks` pieces. */
export function chunkSizeForLimit(totalSize: number, chunkSize: number, maxChunks: number): number {
  if (maxChunks <= 0) return chunkSize;
  return chunkCount(totalSize, chunkSize) <= maxChunks
    ? chunkSize
    : Math.ceil(totalSize / maxChunks);
}

/**
 * Half the size, rounded up to a whole kilobyte so chunk edges stay tidy.
 * `null` when it can't go lower (already at the floor): the upload then fails.
 */
export function halveChunkSize(current: number, minChunk: number): number | null {
  if (current <= minChunk) return null;
  const halved = Math.max(minChunk, Math.ceil(current / 2 / 1024) * 1024);
  return halved < current ? halved : null;
}

/** Byte range `[start, end)` of chunk `index`. */
export function chunkRange(index: number, totalSize: number, chunkSize: number): [number, number] {
  const start = index * chunkSize;
  return [start, Math.min(start + chunkSize, totalSize)];
}

export function isMp4Name(name: string): boolean {
  return /\.mp4$/i.test(name.trim());
}

/**
 * A quick look before anything is sent. The server checks the real bytes (and
 * answers `VIDEO_UPLOAD_INVALID` when they are not an MP4); this only catches the
 * obvious: an empty file or another extension.
 */
export type FileRefusal = "empty" | "notMp4";

export function refuseFile(file: { name: string; size: number }): FileRefusal | null {
  if (file.size <= 0) return "empty";
  if (!isMp4Name(file.name)) return "notMp4";
  return null;
}

/** Title suggestion from a file name: `Dough 101.mp4` → `Dough 101`. */
export function titleFromFileName(name: string): string {
  return name
    .replace(/\.mp4$/i, "")
    .replace(/[_]+/g, " ")
    .trim()
    .slice(0, 200);
}
