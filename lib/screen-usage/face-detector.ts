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
 * Far faces (contract 2 §D): the short-range model sees the frame shrunk to 128×128, so a
 * face about 2 m away or more is too small for it. When the whole frame shows no face at
 * FACE_MIN_CONFIDENCE, the same detector looks again at crops of the frame, which it then
 * sees larger: the centre 60 %, then the left and the right half of the upper 70 %. The
 * first crop with a face wins and its box is mapped back to whole-frame coordinates
 * (mapCropBox, unit tested), so the liveness and box logic see one coordinate system.
 * At most one crop pass per sample, and only while no face is found.
 *
 * The engine files must match the pinned `@mediapipe/tasks-vision` version in
 * package.json — see public/mediapipe/README.md to update them.
 */

import type { BoundingBox, Detection, FaceDetector } from "@mediapipe/tasks-vision";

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
/**
 * A face found only in a crop (a far face) must be surer than a whole-frame one, and be found
 * on CROP_CONFIRM_SAMPLES samples in a row: on a faceless test picture the crops alone scored
 * 0.53-0.59 on about 1 sample in 13 (end-to-end test), which must never count as present.
 */
export const CROP_MIN_CONFIDENCE = 0.7;
export const CROP_CONFIRM_SAMPLES = 2;
/** Per camera: how many samples in a row a crop found a face. */
const cropStreak = new Map<string, number>();
/** The centre crop covers this share of the frame's width and height. */
const CENTRE_CROP_SHARE = 0.6;
/** The side crops cover this share of the frame's height, from the top. */
const UPPER_CROP_SHARE = 0.7;

/** A part of the frame, in fractions of its width (x, w) and height (y, h). */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A rectangle in pixels. */
export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the detector looks again, in this order, when the whole frame shows no face. */
export const FACE_CROPS: readonly CropRect[] = [
  { x: (1 - CENTRE_CROP_SHARE) * HALF, y: (1 - CENTRE_CROP_SHARE) * HALF, w: CENTRE_CROP_SHARE, h: CENTRE_CROP_SHARE },
  { x: 0, y: 0, w: HALF, h: UPPER_CROP_SHARE },
  { x: HALF, y: 0, w: HALF, h: UPPER_CROP_SHARE },
];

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
/** The crops are drawn here (one per page); null where there is no DOM. */
let cropCanvas: HTMLCanvasElement | null = null;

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

/** A crop of a frame this size, in whole pixels (at least 1 × 1). */
export function cropPixels(crop: CropRect, frameWidth: number, frameHeight: number): PixelRect {
  const x = Math.round(crop.x * frameWidth);
  const y = Math.round(crop.y * frameHeight);
  return {
    x,
    y,
    w: Math.max(1, Math.min(frameWidth - x, Math.round(crop.w * frameWidth))),
    h: Math.max(1, Math.min(frameHeight - y, Math.round(crop.h * frameHeight))),
  };
}

/**
 * A box the detector found in an image of `imageWidth` × `imageHeight` pixels showing the part
 * `crop` (pixels) of a frame `frameWidth` pixels wide, as a FaceBox of the whole frame: centre
 * and size in fractions of the frame WIDTH. The whole frame is the crop { 0, 0, width, height }.
 */
export function mapCropBox(
  box: Pick<BoundingBox, "originX" | "originY" | "width" | "height">,
  crop: PixelRect,
  imageWidth: number,
  imageHeight: number,
  frameWidth: number,
): FaceBox {
  const scaleX = crop.w / imageWidth;
  const scaleY = crop.h / imageHeight;
  return {
    cx: (crop.x + (box.originX + box.width * HALF) * scaleX) / frameWidth,
    cy: (crop.y + (box.originY + box.height * HALF) * scaleY) / frameWidth,
    w: (box.width * scaleX) / frameWidth,
    h: (box.height * scaleY) / frameWidth,
  };
}

/** The best detection, its box mapped by `toFrame`. */
function bestOf(detections: Detection[], toFrame: (b: BoundingBox) => FaceBox): FaceReading {
  return detections.reduce<FaceReading>(
    (best, d) => {
      const score = d.categories[0]?.score ?? 0;
      if (score <= best.score) return best;
      return { score, box: d.boundingBox ? toFrame(d.boundingBox) : null };
    },
    { score: 0, box: null },
  );
}

/** VIDEO mode requires strictly increasing timestamps across every call on this detector. */
function nextTimestamp(): number {
  lastTimestamp = Math.max(performance.now(), lastTimestamp + 1);
  return lastTimestamp;
}

/**
 * One crop pass: the crops in FACE_CROPS order, stopping at the first with a face at
 * FACE_MIN_CONFIDENCE; null when none has one (or the crops can't be drawn).
 */
function cropPass(faceDetector: FaceDetector, video: HTMLVideoElement, frameWidth: number, frameHeight: number): FaceReading | null {
  if (typeof document === "undefined" || frameHeight === 0) return null;
  cropCanvas ??= document.createElement("canvas");
  const ctx = cropCanvas.getContext("2d");
  if (!ctx) return null;
  for (const crop of FACE_CROPS) {
    const px = cropPixels(crop, frameWidth, frameHeight);
    if (cropCanvas.width !== px.w) cropCanvas.width = px.w;
    if (cropCanvas.height !== px.h) cropCanvas.height = px.h;
    ctx.drawImage(video, px.x, px.y, px.w, px.h, 0, 0, px.w, px.h);
    const { width, height } = cropCanvas;
    const found = bestOf(faceDetector.detectForVideo(cropCanvas, nextTimestamp()).detections, (b) =>
      mapCropBox(b, px, width, height, frameWidth),
    );
    if (found.score >= CROP_MIN_CONFIDENCE) return found;
  }
  return null;
}

/**
 * The best face in the current frame (score 0 = no face at all); null when it
 * can't tell (frame not ready, detector error) — the caller decides how long
 * it tolerates that. A face counts at FACE_MIN_CONFIDENCE or above. Without one
 * in the whole frame, one crop pass looks for a far face (see the top of this file).
 */
export function detectFace(faceDetector: FaceDetector, video: HTMLVideoElement, cameraKey: string): FaceReading | null {
  try {
    const now = performance.now();
    const cached = recent.get(cameraKey);
    if (cached && now - cached.at < RESULT_TTL_MS) return cached.reading;
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (video.readyState < HAVE_CURRENT_DATA || width === 0) return null;

    // The whole frame is a crop of itself (scale 1); an unknown height changes nothing.
    const whole: PixelRect = { x: 0, y: 0, w: width, h: height || 1 };
    const full = bestOf(faceDetector.detectForVideo(video, nextTimestamp()).detections, (b) =>
      mapCropBox(b, whole, whole.w, whole.h, width),
    );
    let reading = full;
    if (full.score < FACE_MIN_CONFIDENCE) {
      // A failed crop pass keeps the whole frame's answer: it can only add a face, never take one away.
      let cropped: FaceReading | null = null;
      try {
        cropped = cropPass(faceDetector, video, width, height);
      } catch {
        cropped = null;
      }
      const streak = cropped ? (cropStreak.get(cameraKey) ?? 0) + 1 : 0;
      cropStreak.set(cameraKey, streak);
      if (cropped && streak >= CROP_CONFIRM_SAMPLES) reading = cropped;
    } else {
      cropStreak.set(cameraKey, 0);
    }
    recent.set(cameraKey, { at: now, reading });
    return reading;
  } catch {
    return null;
  }
}
