import type { AnnouncementAttachment } from "@/types/announcement.types";
import { safeMediaUrl } from "./media";

/**
 * Files attached to an announcement (PDF, Word, Excel, CSV): the rules the client
 * checks before sending anything, and small pure helpers the composer and the
 * display share. The server is the authority (it answers 422 with its own
 * message); these checks only refuse an obviously wrong file early.
 */

export const DOCUMENT_EXTENSIONS = ["pdf", "doc", "docx", "xls", "xlsx", "csv"] as const;
const BYTES_PER_KB = 1024;
const DOCUMENT_MAX_MB = 25;
/** 25 MB: the server's default limit. */
export const DOCUMENT_MAX_BYTES = DOCUMENT_MAX_MB * BYTES_PER_KB * BYTES_PER_KB;
/** The `accept` value of the file input. */
export const DOCUMENT_ACCEPT = DOCUMENT_EXTENSIONS.map((e) => `.${e}`).join(",");

export type AttachmentKind = "pdf" | "word" | "excel" | "other";

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Which icon a file gets: by extension first, then by MIME type. */
export function attachmentKind(file: { name: string; mime_type?: string | null }): AttachmentKind {
  const ext = extensionOf(file.name);
  if (ext === "pdf") return "pdf";
  if (ext === "doc" || ext === "docx") return "word";
  if (ext === "xls" || ext === "xlsx" || ext === "csv") return "excel";
  const mime = (file.mime_type ?? "").toLowerCase();
  if (mime === "application/pdf") return "pdf";
  if (mime.includes("word")) return "word";
  if (mime.includes("excel") || mime.includes("spreadsheet") || mime === "text/csv") return "excel";
  return "other";
}

export type DocumentValidationCode = "unsupportedType" | "tooLarge" | "emptyFile";

/** null = fine. The UI translates by `code`. */
export function validateDocumentFile(
  file: Pick<File, "name" | "size">,
): { code: DocumentValidationCode; maxBytes?: number } | null {
  if (!(DOCUMENT_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))) {
    return { code: "unsupportedType" };
  }
  if (file.size <= 0) return { code: "emptyFile" };
  if (file.size > DOCUMENT_MAX_BYTES) return { code: "tooLarge", maxBytes: DOCUMENT_MAX_BYTES };
  return null;
}

/**
 * Ids of the files that must be opened before "Got it" (only meaningful while
 * reading is required). A file with no usable link can't be opened, so it never
 * counts: nobody is trapped in a forced popup.
 */
export function requiredAttachmentIds(
  attachments: readonly Pick<AnnouncementAttachment, "id" | "download_required" | "url">[],
): number[] {
  return attachments.filter((a) => a.download_required && safeMediaUrl(a.url)).map((a) => a.id);
}
