/**
 * The face hold (shared contract §6, docs/SCREEN-PROJECT.md §17). Present still needs a face
 * the detector found in live, fresh frames (frame-fresh.ts), but a manager who looks away,
 * leans out of frame or is missed by the detector for a moment stays `visible` for up to
 * FACE_HOLD_MS after the last detected face. If no face comes back, the camera segment is cut
 * at the last face + FACE_HOLD_MS (back-dated, not at the moment the hold ran out). Covered and
 * camera off are not held: they end it at once.
 *
 * Product decision (2026-12-14): present stops 10 s after the last face reading, and a camera
 * that cannot be read (no frame, stale or frozen frames, muted or ended track) is `unverified`
 * after the same 10 s; the hold's back-dated cut means no more than 10 s after the last fresh
 * face ever counts.
 */

export const FACE_HOLD_MS = 10_000;
/**
 * No verdict possible (no picture, stale frames, the detector failing on every frame): the
 * previous state is kept this long, then an uncovered camera is `unverified`. A `visible`
 * camera is then cut at its last face + FACE_HOLD_MS, never later.
 */
export const CANT_TELL_GRACE_MS = 10_000;
/** Consecutive identical readings needed before the camera state changes (2 face readings in a row: visible). */
export const CAMERA_FLIP_SAMPLES = 2;

export type HoldCameraState = "visible" | "no_face" | "covered" | "unverified";

export type FaceHoldStep =
  /** Inside the hold: stay `visible`, ignore this reading. */
  | { kind: "hold" }
  /** The hold is over: change to the reading now, cut at `at` (last face + hold), no second reading needed. */
  | { kind: "cut"; at: number }
  /** Not a hold case: the usual two-readings rule applies. */
  | { kind: "normal" };

/**
 * @param current    the camera segment's state now
 * @param reading    what this sample says (null = can't tell)
 * @param lastFaceAt the last sample that found a face (null: none since the camera came on)
 * @param at         this sample's time
 */
export function faceHoldStep(
  current: HoldCameraState,
  reading: HoldCameraState | null,
  lastFaceAt: number | null,
  at: number,
): FaceHoldStep {
  const losesFace = reading === "no_face" || reading === "unverified";
  if (current !== "visible" || lastFaceAt === null || !losesFace) return { kind: "normal" };
  const holdEnd = lastFaceAt + FACE_HOLD_MS;
  return at < holdEnd ? { kind: "hold" } : { kind: "cut", at: holdEnd };
}
