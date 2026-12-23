/**
 * What may be attached to a dispute: JPG, PNG, WebP, HEIC, PDF, MP4, WebM and MOV,
 * up to 50 MB each. Checked before the upload so nobody waits minutes for a "no".
 */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILE_MB = 50;

/** By extension: Windows gives a HEIC photo no MIME type at all. */
const KIND_BY_EXTENSION: Record<string, FileKind> = {
  jpg: "image",
  jpeg: "image",
  png: "image",
  webp: "image",
  heic: "heic",
  pdf: "pdf",
  mp4: "video",
  webm: "video",
  mov: "video",
};

export type FileKind = "image" | "heic" | "pdf" | "video" | "other";

export const FILE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,application/pdf,video/mp4,video/webm,video/quicktime,.jpg,.jpeg,.png,.webp,.heic,.pdf,.mp4,.webm,.mov";

const extensionOf = (name: string): string => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";

export function kindOf(name: string, mimeType = ""): FileKind {
  const mime = mimeType.toLowerCase();
  if (mime.includes("heic") || mime.includes("heif")) return "heic";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime === "application/pdf") return "pdf";
  return KIND_BY_EXTENSION[extensionOf(name)] ?? "other";
}

export type FileProblem = "type" | "size" | "empty";

export function problemWith(file: { name: string; size: number }): FileProblem | null {
  if (!(extensionOf(file.name) in KIND_BY_EXTENSION)) return "type";
  if (file.size === 0) return "empty";
  if (file.size > MAX_FILE_BYTES) return "size";
  return null;
}

export function readableSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Only a real web address may become a link. */
export function safeFileUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}
