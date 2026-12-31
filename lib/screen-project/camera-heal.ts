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
 * Store 27, 2026-12-31: after a page reload a manager's sending side of one room was dead from the
 * start. Neither camera nor microphone reached the station for 35 minutes, six republishes changed
 * nothing, and the station never listed the manager's video, so the tile's other check (the
 * station says "not arriving", tile-recovery.ts) had nothing to act on. Switching to another room
 * worked at once. So a republish that does not bring packets back is followed by re-joining the
 * room (cameraHealAction): CAMERA_REJOIN_WAIT_MS after the last try, and after CAMERA_HEAL_TRIES
 * tries in a row, one per CAMERA_HEAL_BACKOFF_MS. The state outlives the re-join.
 *
 * Pure, so it is unit tested. Run: `npm test`.
 */

/** The wait between two republishes. */
export const CAMERA_HEAL_COOLDOWN_MS = 60_000;
/** This many republishes in a row without packets coming back, then the long wait. */
export const CAMERA_HEAL_TRIES = 3;
/** The wait between republishes once the first ones did not help. */
export const CAMERA_HEAL_BACKOFF_MS = 600_000;

/** After a republish that did not help, the room is re-joined this long after the last try at the earliest. */
export const CAMERA_REJOIN_WAIT_MS = 20_000;

export type CameraHealAction = "republish" | "rejoin";

export interface CameraHealState {
  /** Republishes and re-joins since packets were last seen leaving. */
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

/**
 * What to do about a camera that is not leaving, now (null: wait). The first try republishes; the
 * tries after it re-join the room when the tile can (`canRejoin`), and republish when it cannot.
 */
export function cameraHealAction(state: CameraHealState, now: number, canRejoin: boolean): CameraHealAction | null {
  if (state.lastAt === null || state.tries === 0 || !canRejoin) return cameraHealAllowed(state, now) ? "republish" : null;
  const wait = state.tries >= CAMERA_HEAL_TRIES ? CAMERA_HEAL_BACKOFF_MS : CAMERA_REJOIN_WAIT_MS;
  return now - state.lastAt >= wait ? "rejoin" : null;
}

/** After a republish or a re-join. */
export const afterCameraHeal = (state: CameraHealState, now: number): CameraHealState => ({ tries: state.tries + 1, lastAt: now });

/** Packets were seen leaving: the count of failed tries starts over (the last try's time stays, for the cooldown). */
export const afterCameraSending = (state: CameraHealState): CameraHealState => (state.tries === 0 ? state : { ...state, tries: 0 });
