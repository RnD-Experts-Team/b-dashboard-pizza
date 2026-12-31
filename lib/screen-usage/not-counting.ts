/**
 * "A face is on camera but the time is not being counted", and why.
 *
 * The live counter's banner used to say "You're counted as present" from the manager's own
 * camera alone, while the count also needs more. Four things take a face's time away, and
 * the manager can act on each differently:
 *   unconfirmed  the station did not confirm it received the video;
 *   blocked      the station was not receiving the video, or its page was hidden;
 *   controlsOff  the station's camera or mic was switched off from the dashboard;
 *   still        the picture has not moved: the count is paused until it does (and that time
 *                is lost for good only if it stays still for 3 minutes).
 *
 * `reasonsOf` reads them off the live totals; `notCountingNow` looks at how they grew over
 * the last moments and names the largest one when most of the newly connected time was lost.
 *
 * Pure, so it is unit tested. Run: `npm test`.
 */

import type { LiveTotals } from "./live-totals";

/** How far back the banner looks (the count itself runs about 7 s behind). */
export const NOT_COUNTING_WINDOW_MS = 30_000;
/** At least this much newly connected time (s) before anything is said. */
export const NOT_COUNTING_MIN_SECONDS = 10;
/** This share of it lost = not being counted. */
export const NOT_COUNTING_SHARE = 0.5;

export const LOST_REASONS = ["unconfirmed", "blocked", "controlsOff", "still"] as const;
export type LostReason = (typeof LOST_REASONS)[number];
/** Seconds lost so far, by reason. */
export type LostReasons = Record<LostReason, number>;

type Parts = Pick<LiveTotals, "connected" | "present" | "noFace" | "covered" | "unverified" | "cameraOff">;

/** Connected time (s) with a face on camera that did not count: neither present nor one of the camera's own reasons. */
export function lostOf(t: Parts): number {
  return Math.max(0, t.connected - t.present - t.noFace - t.covered - t.unverified - t.cameraOff);
}

/**
 * Why a face's time did not count.
 * @param all    the live totals with nothing held back
 * @param shown  the totals shown: present held back while the picture has not moved
 */
export function reasonsOf(all: LiveTotals, shown: Pick<LiveTotals, "present">): LostReasons {
  const named = all.presentUnconfirmed + all.presentBlocked + all.presentControlsOff;
  // What the station-side reasons do not explain is a picture flagged as still; with it, the
  // time held back now because the picture has not moved yet.
  const still = Math.max(0, lostOf(all) - named) + Math.max(0, all.present - shown.present);
  return { unconfirmed: all.presentUnconfirmed, blocked: all.presentBlocked, controlsOff: all.presentControlsOff, still };
}

export interface CountSample {
  at: number;
  connected: number;
  reasons: LostReasons;
}

const lostTotal = (r: LostReasons) => LOST_REASONS.reduce((sum, key) => sum + r[key], 0);

/** The samples of the last NOT_COUNTING_WINDOW_MS, with this one added. */
export function withSample(samples: readonly CountSample[], sample: CountSample): CountSample[] {
  // A connected total that went down (a new shift) starts the look over.
  const last = samples[samples.length - 1];
  const kept = last && sample.connected < last.connected ? [] : samples;
  return [...kept.filter((s) => sample.at - s.at <= NOT_COUNTING_WINDOW_MS), sample];
}

/** The reason most of the time connected over the window was lost to; null: it is being counted. */
export function notCountingNow(samples: readonly CountSample[]): LostReason | null {
  if (samples.length < 2) return null;
  const first = samples[0];
  const last = samples[samples.length - 1];
  const connected = last.connected - first.connected;
  if (connected < NOT_COUNTING_MIN_SECONDS) return null;
  if (lostTotal(last.reasons) - lostTotal(first.reasons) < connected * NOT_COUNTING_SHARE) return null;
  const grew = (key: LostReason) => last.reasons[key] - first.reasons[key];
  return LOST_REASONS.reduce((worst, key) => (grew(key) > grew(worst) ? key : worst), LOST_REASONS[0]);
}
