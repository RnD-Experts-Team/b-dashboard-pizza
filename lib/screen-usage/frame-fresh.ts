/**
 * Is the manager's camera giving LIVE frames? (PRESENT needs a face in live, fresh frames.)
 *
 * A frozen last frame still has a face in it: a track whose camera stalled, a track LiveKit
 * replaced (restartTrack) while the sampler still reads the old one, a muted or ended track.
 * So a sample only counts when a NEW FRAME has arrived recently, and only frame evidence
 * proves that:
 *  - requestVideoFrameCallback calls (one per presented frame; not called in a hidden tab);
 *  - getVideoPlaybackQuality().totalVideoFrames.
 * Either one growing since the previous sample is a new frame.
 *
 * video.currentTime is NOT frame evidence: in Chromium a MediaStream <video>'s currentTime
 * keeps running on the wall clock while no frame arrives (measured: currentTime 3.5 -> 7.5 s
 * while totalVideoFrames stayed 40 and the rVFC calls stayed 38). It is used only on a browser
 * that has neither frame counter, as the one signal left there (a weaker proof, said so here).
 */

/** Frames older than this are stale: two camera samples (1 s apart) without a new frame. */
export const FRAME_STALE_MS = 2_000;

/** The frame counters read at one sample. */
export interface FrameMark {
  /** video.currentTime, seconds. Only used when neither counter below exists. */
  time: number;
  /** getVideoPlaybackQuality().totalVideoFrames; null when the browser does not have it. */
  frames: number | null;
  /** requestVideoFrameCallback calls so far; null when the browser does not have it. */
  callbacks: number | null;
}

/** The browser gives at least one real frame counter. */
const hasFrameCounter = (m: FrameMark): boolean => m.frames !== null || m.callbacks !== null;

/** `cur` grew past `prev`; a counter missing on either side proves nothing. */
const grew = (prev: number | null, cur: number | null): boolean => prev !== null && cur !== null && cur > prev;

/** A new frame arrived between the two samples. The first sample proves nothing yet. */
export function frameAdvanced(prev: FrameMark | null, cur: FrameMark): boolean {
  if (!prev) return false;
  if (hasFrameCounter(prev) || hasFrameCounter(cur)) return grew(prev.frames, cur.frames) || grew(prev.callbacks, cur.callbacks);
  // Fallback, only without any frame counter: the playback time moved.
  return cur.time !== prev.time;
}

export interface FrameFreshInput {
  /** MediaStreamTrack.readyState is "ended". */
  ended: boolean;
  /** MediaStreamTrack.muted: the source gives no frames for now. */
  muted: boolean;
  /** The last sample whose frame had advanced (null: none yet). */
  lastAdvanceAt: number | null;
  now: number;
}

/** Fresh = a live, unmuted track whose frame advanced within FRAME_STALE_MS. Anything else: can't tell. */
export function isFrameFresh({ ended, muted, lastAdvanceAt, now }: FrameFreshInput): boolean {
  if (ended || muted || lastAdvanceAt === null) return false;
  return now - lastAdvanceAt <= FRAME_STALE_MS;
}
