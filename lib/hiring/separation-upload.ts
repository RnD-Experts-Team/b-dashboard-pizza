/**
 * Files sent with a separation request: what may be attached, and what a failed
 * upload means. Pure logic, no React.
 *
 * The hiring service checks the same rules again, by content: a program renamed
 * to `.zip` passes here and is refused there with a 422.
 */
import axios from "axios";

export const MAX_FILE_MB = 20;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;

/** For the file picker. It is only a hint: "All files" still lets anything through. */
export const FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx,.zip";

const ALLOWED_FILES = /\.(pdf|jpe?g|png|docx?|zip)$/i;

export type FileProblem = "type" | "size";

export interface RefusedFile {
  name: string;
  problem: FileProblem;
}

export function fileProblem(file: { name: string; size: number }): FileProblem | null {
  if (!ALLOWED_FILES.test(file.name)) return "type";
  if (file.size > MAX_FILE_BYTES) return "size";
  return null;
}

/** Keeps the good files of a selection and names the ones left out. */
export function splitFiles<T extends { name: string; size: number }>(
  files: T[],
): { accepted: T[]; refused: RefusedFile[] } {
  const accepted: T[] = [];
  const refused: RefusedFile[] = [];
  for (const file of files) {
    const problem = fileProblem(file);
    if (problem) refused.push({ name: file.name, problem });
    else accepted.push(file);
  }
  return { accepted, refused };
}

export function isZipFile(name: string): boolean {
  return /\.zip$/i.test(name);
}

/**
 * Why an upload failed, when the server did not say so itself:
 *
 * - `unconfirmed`: no answer came back (timeout, lost connection, gateway error).
 *   The request may be saved, so sending it again could create a second one.
 * - `tooLarge`: a server on the way refused the whole upload for its size. There
 *   is no limit on how many files are sent, only on each one.
 *
 * Null means the error explains itself.
 */
export type UploadFailure = "unconfirmed" | "tooLarge";

export function uploadFailure(err: unknown): UploadFailure | null {
  if (!axios.isAxiosError(err) || axios.isCancel(err)) return null;
  if (!err.response) return "unconfirmed";

  const { status, data } = err.response;
  if (status === 413) return "tooLarge";

  // A gateway status with a `message` comes from the hiring service itself.
  const explained =
    typeof (data as { message?: unknown } | null | undefined)?.message === "string";
  if (!explained && (status === 502 || status === 504 || status === 524)) return "unconfirmed";
  return null;
}
