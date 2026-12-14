/**
 * How a manager's station tile (components/screen-project/screen-tile.tsx) recovers by itself.
 *
 *  - Connect retry: LiveKit gives up at once when the network is down ("could not establish
 *    signal connection"). The tile tries again after 2 s, 5 s, 10 s, then every 30 s, until it
 *    connects, the session ends or the tile unmounts. The manual Retry stays.
 *  - Media self-heal: the page says it is connected and publishes its camera (or mic), yet the
 *    station's witness message says that manager's video (or audio) is not arriving. After 20 s
 *    of that without a break, the tile reconnects its room, at most once per 2 minutes.
 *
 * Pure: the tile feeds it the clock and what it sees. Run the tests: `npm test`.
 */

/** The waits before the first connect retries; after these, RETRY_STEADY_MS each time. */
const FIRST_RETRY_MS = 2_000;
const SECOND_RETRY_MS = 5_000;
const THIRD_RETRY_MS = 10_000;
export const RETRY_DELAYS_MS: readonly number[] = [FIRST_RETRY_MS, SECOND_RETRY_MS, THIRD_RETRY_MS];
/** The wait between retries once the first ones failed. */
export const RETRY_STEADY_MS = 30_000;

/**
 * The wait before the next connect retry after `failures` failed attempts in a row (1 = the
 * first failure): 2 s, 5 s, 10 s, then 30 s.
 */
export function retryDelayMs(failures: number): number {
  const index = Math.max(0, Math.floor(failures) - 1);
  return RETRY_DELAYS_MS[index] ?? RETRY_STEADY_MS;
}

/** The station must say "not arriving" this long without a break before the tile reconnects. */
export const MEDIA_STALL_MS = 20_000;
/** At most one self-heal reconnect per tile in this window. */
export const SELF_HEAL_COOLDOWN_MS = 120_000;

export type StalledMedia = "video" | "audio";

/** One look at the tile's media, as the station reports it. */
export interface MediaLook {
  now: number;
  /** The tile's room is Connected. */
  connected: boolean;
  /** This manager's camera is published and enabled in this room. */
  cameraOn: boolean;
  /** This manager's microphone is published and enabled in this room. */
  micOn: boolean;
  /** The station's report for this manager's video: true arrives, false not, undefined unknown (no or stale report, not listed). */
  videoArrives: boolean | undefined;
  /** The same for this manager's microphone audio (the optional `hear` map). */
  audioArrives: boolean | undefined;
}

export interface MediaStallTracker {
  /** Feeds one look; returns the media that has not arrived for MEDIA_STALL_MS (null: none). */
  sample(look: MediaLook): StalledMedia | null;
}

/** Since when one medium is reported as not arriving, given one look; null when the stretch is broken. */
function badSinceOf(prev: number | null, now: number, sending: boolean, arrives: boolean | undefined): number | null {
  if (!sending || arrives !== false) return null;
  return prev ?? now;
}

/**
 * Tracks, per medium, how long the station has said it does not arrive while the page sends
 * it. Anything else (disconnected, camera or mic off, an unknown or "arrives" report) breaks
 * the stretch. Once a medium is returned, its stretch starts over.
 */
export function createMediaStallTracker(): MediaStallTracker {
  let videoBadSince: number | null = null;
  let audioBadSince: number | null = null;
  return {
    sample(look) {
      videoBadSince = badSinceOf(videoBadSince, look.now, look.connected && look.cameraOn, look.videoArrives);
      audioBadSince = badSinceOf(audioBadSince, look.now, look.connected && look.micOn, look.audioArrives);
      if (videoBadSince !== null && look.now - videoBadSince >= MEDIA_STALL_MS) {
        videoBadSince = null;
        return "video";
      }
      if (audioBadSince !== null && look.now - audioBadSince >= MEDIA_STALL_MS) {
        audioBadSince = null;
        return "audio";
      }
      return null;
    },
  };
}

/** Whether a self-heal reconnect may happen now, given the last one (null: none yet). */
export function selfHealAllowed(lastHealAt: number | null, now: number): boolean {
  return lastHealAt === null || now - lastHealAt >= SELF_HEAL_COOLDOWN_MS;
}
