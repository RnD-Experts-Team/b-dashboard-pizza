/**
 * A course cover: one jpg / png / webp image, at most 5 MB (guide §4). The
 * server checks the real content; this only spares the user a round trip, so the
 * type test accepts the MIME type or, when the browser gives none, the extension.
 */

export const COVER_MAX_BYTES = 5 * 1024 * 1024;
export const COVER_ACCEPT = "image/jpeg,image/png,image/webp";
export const COVER_TYPES_LABEL = "JPG, PNG, WebP";

const EXTENSION = /\.(jpe?g|png|webp)$/i;
const MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export type CoverProblem = "type" | "size";

/** What is wrong with this file as a cover, or `null` when it is fine. */
export function coverProblem(file: { name: string; type: string; size: number }): CoverProblem | null {
  const typeOk = file.type ? MIME.has(file.type) : EXTENSION.test(file.name);
  if (!typeOk) return "type";
  if (file.size > COVER_MAX_BYTES) return "size";
  return null;
}
