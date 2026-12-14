/**
 * Is the manager's camera giving LIVE frames? (PRESENT needs a face in live, fresh frames.)
 *
 * A frozen last frame still has a face in it: a track whose camera stalled, a track LiveKit
 * replaced (restartTrack) while the sampler still reads the old one, a muted or ended track.
 * So a sample only counts when the frame has advanced recently. "Advanced" is any of three
 * counters moving since the previous sample, because none of them works everywhere:
 *  - video.currentTime: for a MediaStream it is the current frame's timestamp, so it stops
 *    with the frames (and keeps going in a hidden tab);
 *  - getVideoPlaybackQuality().totalVideoFrames;
 *  - requestVideoFrameCallback calls (not called in a hidden tab).
 */

/** Frames older than this are stale: two camera samples (1 s apart) without a new frame. */
export const FRAME_STALE_MS = 2_000;

/** The frame counters read at one sample. */
export interface FrameMark {
  /** video.currentTime, seconds. */
  time: number;
  /** getVideoPlaybackQuality().totalVideoFrames (0 when unsupported). */
  frames: number;
  /** requestVideoFrameCallback calls so far (0 when unsupported). */
  callbacks: number;
}

/** A new frame arrived between the two samples. The first sample proves nothing yet. */
export function frameAdvanced(prev: FrameMark | null, cur: FrameMark): boolean {
  if (!prev) return false;
  return cur.time !== prev.time || cur.frames > prev.frames || cur.callbacks > prev.callbacks;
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
