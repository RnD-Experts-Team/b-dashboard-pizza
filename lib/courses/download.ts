/**
 * Saving a downloaded Blob (the report export). The export needs the bearer
 * header, so it cannot be a plain link: it is fetched as a Blob and saved here.
 */

const FILENAME_RE = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i;

/** The file name out of a `Content-Disposition` header, or `fallback`. */
export function filenameFromDisposition(
  disposition: string | null | undefined,
  fallback: string,
): string {
  if (!disposition) return fallback;
  const match = FILENAME_RE.exec(disposition);
  if (!match) return fallback;
  try {
    return decodeURIComponent(match[1]).trim() || fallback;
  } catch {
    return match[1].trim() || fallback;
  }
}

/** Offer `blob` to the user as a file download. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before the URL is released.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
