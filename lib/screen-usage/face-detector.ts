/**
 * "Is there a face in front of the manager's camera?" — Google MediaPipe
 * BlazeFace (short range), running entirely in the browser. Only a score and
 * the face's box (numbers) ever leave this file; no image is sent anywhere.
 *
 * Loaded lazily, once per page, the first time a manager's camera is on: the
 * engine (`vision_wasm_internal.*`) and the model are served from
 * `public/mediapipe/` (same origin, so the CSP needs nothing new beyond the
 * existing 'wasm-unsafe-eval'). It never throws.
 *
 * Fail CLOSED (docs/SCREEN-PROJECT.md §17): when the detector can't load — no
 * WebAssembly SIMD, an old browser, or somebody blocking `/mediapipe/*` — the
 * caller must NOT count an uncovered camera as a face. `faceDetectorNow()`
 * says where the load stands, and a failed load is tried again every
 * FACE_DETECTOR_RETRY_MS instead of being cached for the life of the page.
 *
 * The engine files must match the pinned `@mediapipe/tasks-vision` version in
 * package.json — see public/mediapipe/README.md to update them.
 */

import type { FaceDetector } from "@mediapipe/tasks-vision";

const BASE = "/mediapipe";
/** A face counts when the detector is at least this sure (0–1). */
export const FACE_MIN_CONFIDENCE = 0.5;
/** While the detector is still loading, callers may keep their previous answer for this long, counted from the first load attempt. */
export const FACE_DETECTOR_GRACE_MS = 20_000;
/** A failed (or hung) load is tried again this often. */
export const FACE_DETECTOR_RETRY_MS = 60_000;
/**
 * Several tiles sample the same camera (one track per station room, one device): a recent
 * answer for the same camera is reused, so the detector runs about once a second per camera
 * however many tiles are open. Shorter than the 1 s sampling, so one tile never gets its own
 * previous answer back.
 */
const RESULT_TTL_MS = 900;
/** The detector reports every candidate from this score up; the caller compares the best one to FACE_MIN_CONFIDENCE. */
const MIN_REPORTED_CONFIDENCE = 0.2;
/** HTMLMediaElement.HAVE_CURRENT_DATA: the video has a frame to read. */
const HAVE_CURRENT_DATA = 2;
const HALF = 0.5;

export type FaceDetectorStatus = "loading" | "ready" | "unavailable";

/**
 * The best face in a frame. The box is in fractions of the frame WIDTH (both
 * axes, so a horizontal and a vertical move of the same size compare equal);
 * null when no face was found at all.
 */
export interface FaceBox {
  /** Centre of the box. */
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface FaceReading {
  /** Best face score in the frame, 0–1 (0 = no face at all). */
  score: number;
  box: FaceBox | null;
}

let detector: FaceDetector | null = null;
let attempt: Promise<FaceDetector | null> | null = null;
/** When the very first load began: the grace period is counted from here, once per page. */
let firstAttemptAt: number | null = null;
let lastAttemptAt = 0;
/** The latest finished attempt failed. */
let failed = false;
let lastTimestamp = 0;
const recent = new Map<string, { at: number; reading: FaceReading }>();

async function create(): Promise<FaceDetector | null> {
  try {
    const { FaceDetector } = await import("@mediapipe/tasks-vision");
    return await FaceDetector.createFromOptions(
      {
        wasmLoaderPath: `${BASE}/vision_wasm_internal.js`,
        wasmBinaryPath: `${BASE}/vision_wasm_internal.wasm`,
      },
      {
        baseOptions: { modelAssetPath: `${BASE}/blaze_face_short_range.tflite`, delegate: "CPU" },
        runningMode: "VIDEO",
        minDetectionConfidence: MIN_REPORTED_CONFIDENCE,
      },
    );
  } catch {
    return null;
  }
}

/**
 * Starts loading the detector, or returns the load in progress. Resolves to
 * null when it can't load; unlike before, that failure is not kept: the next
 * call starts a new attempt.
 */
export function loadFaceDetector(): Promise<FaceDetector | null> {
  if (detector) return Promise.resolve(detector);
  if (attempt) return attempt;
  const now = Date.now();
  firstAttemptAt ??= now;
  lastAttemptAt = now;
  const run = async (): Promise<FaceDetector | null> => {
    const created = await create();
    if (created && !detector) detector = created;
    // Only the current attempt settles the status: an abandoned (hung) one that fails late changes nothing.
    const current = attempt === mine;
    if (detector) failed = false;
    else if (current) failed = true;
    if (current) attempt = null;
    return detector;
  };
  const mine = run();
  attempt = mine;
  return mine;
}

/**
 * Where the detector stands right now, and it keeps the loading going: the
 * first call starts it, and while it is unavailable a new attempt is made
 * every FACE_DETECTOR_RETRY_MS (a load that hangs that long is abandoned for a
 * fresh one). Cheap: meant to be called on every camera sample.
 *
 *   ready        the detector can be used
 *   loading      first load, still inside the grace period
 *   unavailable  the load failed, or has not finished within the grace period
 */
export function faceDetectorNow(): { detector: FaceDetector | null; status: FaceDetectorStatus } {
  if (detector) return { detector, status: "ready" };
  const now = Date.now();
  if (attempt && now - lastAttemptAt >= FACE_DETECTOR_RETRY_MS) {
    // Hung: let a new attempt start. If the old one still finishes, its detector is used.
    attempt = null;
    failed = true;
  }
  if (!attempt && (firstAttemptAt === null || now - lastAttemptAt >= FACE_DETECTOR_RETRY_MS)) void loadFaceDetector();
  const inGrace = firstAttemptAt !== null && now - firstAttemptAt <= FACE_DETECTOR_GRACE_MS;
  return { detector: null, status: !failed && inGrace ? "loading" : "unavailable" };
}

/**
 * The best face in the current frame (score 0 = no face at all); null when it
 * can't tell (frame not ready, detector error) — the caller decides how long
 * it tolerates that. A face counts at FACE_MIN_CONFIDENCE or above.
 */
export function detectFace(faceDetector: FaceDetector, video: HTMLVideoElement, cameraKey: string): FaceReading | null {
  try {
    const now = performance.now();
    const cached = recent.get(cameraKey);
    if (cached && now - cached.at < RESULT_TTL_MS) return cached.reading;
    const width = video.videoWidth;
    if (video.readyState < HAVE_CURRENT_DATA || width === 0) return null;

    // VIDEO mode requires strictly increasing timestamps across every call on this detector.
    lastTimestamp = Math.max(now, lastTimestamp + 1);
    const result = faceDetector.detectForVideo(video, lastTimestamp);
    const reading = result.detections.reduce<FaceReading>(
      (best, d) => {
        const score = d.categories[0]?.score ?? 0;
        if (score <= best.score) return best;
        const b = d.boundingBox;
        return {
          score,
          box: b
            ? { cx: (b.originX + b.width * HALF) / width, cy: (b.originY + b.height * HALF) / width, w: b.width / width, h: b.height / width }
            : null,
        };
      },
      { score: 0, box: null },
    );
    recent.set(cameraKey, { at: now, reading });
    return reading;
  } catch {
    return null;
  }
}
