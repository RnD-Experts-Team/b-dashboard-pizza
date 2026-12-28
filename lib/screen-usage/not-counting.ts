/**
 * "A face is on camera but the time is not being counted": the live counter's banner used to say
 * "You're counted as present" from the manager's own camera alone, while the count also needs the
 * station's side (it confirmed the video, its page was not hidden, its camera and mic were not
 * switched off from the dashboard, the face was not flagged as still). Time lost that way had no
 * line in the card either.
 *
 * `lostOf` is that time: connected time that is neither present nor one of the camera's own
 * reasons. `notCountingNow` looks at how it grew over the last moments: when most of the newly
 * connected time went there, the face is not being counted right now.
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

type Parts = Pick<LiveTotals, "connected" | "present" | "noFace" | "covered" | "unverified" | "cameraOff">;

/** Connected time (s) with a face on camera that did not count, for a reason on the station's side. */
export function lostOf(t: Parts): number {
  return Math.max(0, t.connected - t.present - t.noFace - t.covered - t.unverified - t.cameraOff);
}

export interface CountSample {
  at: number;
  connected: number;
  lost: number;
}

/** The samples of the last NOT_COUNTING_WINDOW_MS, with this one added. */
export function withSample(samples: readonly CountSample[], sample: CountSample): CountSample[] {
  // A total that went down (a new shift) starts the look over.
  const last = samples[samples.length - 1];
  const kept = last && (sample.connected < last.connected || sample.lost < last.lost) ? [] : samples;
  return [...kept.filter((s) => sample.at - s.at <= NOT_COUNTING_WINDOW_MS), sample];
}

/** Most of the time connected over the window was lost. */
export function notCountingNow(samples: readonly CountSample[]): boolean {
  if (samples.length < 2) return false;
  const first = samples[0];
  const last = samples[samples.length - 1];
  const connected = last.connected - first.connected;
  return connected >= NOT_COUNTING_MIN_SECONDS && last.lost - first.lost >= connected * NOT_COUNTING_SHARE;
}
