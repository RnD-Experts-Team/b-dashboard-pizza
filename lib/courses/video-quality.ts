import type { BuilderLesson, TranscodeStatus, VideoQuality } from "@/types/courses.types";

/** The learner's own pick, kept on this device. */
export const QUALITY_STORAGE_KEY = "course-video-quality";

export type QualityKey = VideoQuality["key"];

/** Low → high. */
const ORDER: readonly QualityKey[] = ["low", "medium", "high"];

function isKey(value: unknown): value is QualityKey {
  return typeof value === "string" && (ORDER as readonly string[]).includes(value);
}

/**
 * The level to use when `wanted` is not there: the nearest one, and the lower of two
 * equally near (a weak connection is the worse thing to guess wrong). `null` = no levels.
 */
export function nearestKey(wanted: QualityKey, qualities: readonly VideoQuality[]): QualityKey | null {
  const at = ORDER.indexOf(wanted);
  const rank = (key: QualityKey) => Math.abs(ORDER.indexOf(key) - at) * ORDER.length + ORDER.indexOf(key);
  return qualities.reduce<QualityKey | null>(
    (best, q) => (best === null || rank(q.key) < rank(best) ? q.key : best),
    null,
  );
}

/** The first level in `candidates` the video has, or `null`. */
function firstAvailable(candidates: readonly QualityKey[], qualities: readonly VideoQuality[]): QualityKey | null {
  return candidates.find((key) => qualities.some((q) => q.key === key)) ?? null;
}

/**
 * What the connection suggests: `slow-2g`/`2g` → low, anything else → medium.
 * Never high on its own: 480p is under half of 720p's bytes, and the server's
 * upload is shared by everyone watching. High is the learner's own pick, and
 * that pick is remembered.
 */
export function levelForConnection(effectiveType: string | null | undefined): QualityKey {
  return effectiveType === "slow-2g" || effectiveType === "2g" ? "low" : "medium";
}

/** The level a video starts at: the saved pick if it exists, else by connection, else the nearest. */
export function startingKey(
  qualities: readonly VideoQuality[],
  saved: string | null | undefined,
  effectiveType: string | null | undefined,
): QualityKey {
  const wanted = isKey(saved) ? saved : levelForConnection(effectiveType);
  return nearestKey(wanted, qualities) ?? "high";
}

/** One level down from `current`, or `null` when it is already the lowest there is. */
export function lowerKey(current: QualityKey, qualities: readonly VideoQuality[]): QualityKey | null {
  return firstAvailable(ORDER.slice(0, ORDER.indexOf(current)).reverse(), qualities);
}

/** One level up from `current`, or `null` when it is already the highest there is. */
export function higherKey(current: QualityKey, qualities: readonly VideoQuality[]): QualityKey | null {
  return firstAvailable(ORDER.slice(ORDER.indexOf(current) + 1), qualities);
}

/** The lower-quality copies are still being made. */
export function isTranscoding(status: TranscodeStatus): boolean {
  return status === "pending" || status === "processing" || status === "downloading";
}

/** Does any video lesson still have copies being made? */
export function anyTranscoding(lessons: readonly Pick<BuilderLesson, "video">[] | undefined): boolean {
  return !!lessons?.some((l) => l.video && isTranscoding(l.video.transcode_status));
}

/** The saved pick; never throws (storage can be blocked). */
export function readSavedQuality(): string | null {
  try {
    return window.localStorage.getItem(QUALITY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveQuality(key: QualityKey): void {
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, key);
  } catch {
    /* blocked or full: the pick just lasts this visit */
  }
}

/** `navigator.connection.effectiveType`, where the browser has it. */
export function connectionType(): string | null {
  if (typeof navigator === "undefined") return null;
  const connection = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
  return connection?.effectiveType ?? null;
}

export function isQualityKey(value: string): value is QualityKey {
  return isKey(value);
}
