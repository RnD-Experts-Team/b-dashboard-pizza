/**
 * When a manager's own camera is provably not leaving their browser, the tile republishes it.
 *
 * Store 17, 2026-12-30: a manager's page saw her face for 92 minutes that did not count, because
 * the station in her main tile was online and reported no video arriving. The stretches began
 * when she switched tiles or turned the camera on, or in the middle of a stream, and ended when
 * the connection was rebuilt. The tile turns the camera on once and ignores a failure; and after
 * a broken link a page can keep a publication the server no longer lists (seen on a station,
 * lib/station-witness/send-stall.ts).
 *
 * The tile judges its camera with the station's own rule (nextSendState): the camera is wanted,
 * the station is in the room, and either nothing is published, the server does not list the
 * track, or no video packets leave for SEND_STALL_MS. Then it republishes the camera, which is
 * lighter than re-joining the room.
 *
 * It never acts on a slow link: packets that are leaving, however few, are not a dead sender.
 * Republishing restarts the capture for a moment, so it is rationed: CAMERA_HEAL_COOLDOWN_MS
 * between tries, and after CAMERA_HEAL_TRIES in a row that did not bring packets back, one try
 * per CAMERA_HEAL_BACKOFF_MS.
 *
 * Pure, so it is unit tested. Run: `npm test`.
 */

/** The wait between two republishes. */
export const CAMERA_HEAL_COOLDOWN_MS = 60_000;
/** This many republishes in a row without packets coming back, then the long wait. */
export const CAMERA_HEAL_TRIES = 3;
/** The wait between republishes once the first ones did not help. */
export const CAMERA_HEAL_BACKOFF_MS = 600_000;

export interface CameraHealState {
  /** Republishes since packets were last seen leaving. */
  tries: number;
  /** When the last one was made; null: none yet. */
  lastAt: number | null;
}

export const NO_CAMERA_HEAL: CameraHealState = { tries: 0, lastAt: null };

/** May the camera be republished now? */
export function cameraHealAllowed(state: CameraHealState, now: number): boolean {
  if (state.lastAt === null) return true;
  const wait = state.tries >= CAMERA_HEAL_TRIES ? CAMERA_HEAL_BACKOFF_MS : CAMERA_HEAL_COOLDOWN_MS;
  return now - state.lastAt >= wait;
}

/** After a republish. */
export const afterCameraHeal = (state: CameraHealState, now: number): CameraHealState => ({ tries: state.tries + 1, lastAt: now });

/** Packets were seen leaving: the count of failed tries starts over (the last try's time stays, for the cooldown). */
export const afterCameraSending = (state: CameraHealState): CameraHealState => (state.tries === 0 ? state : { ...state, tries: 0 });
