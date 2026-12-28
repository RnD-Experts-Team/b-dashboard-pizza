/**
 * Suspected playback: the mic is "talking" because a song or a recording plays next to it.
 *
 * A person speaking leaves gaps: between words, for breath, while the other side answers.
 * Over a minute of conversation a fifth or more of the time is quiet. Music has almost none.
 * So the page looks at the mic level ten times a second and keeps the last PLAYBACK_WINDOW_MS:
 * when that whole window is full, LiveKit counted the person as speaking for most of it, and
 * less than PLAYBACK_MAX_QUIET of it was quiet, the stretch is flagged, back-dated to the
 * window's start. The flag stays until the quiet share recovers to PLAYBACK_CLEAR_QUIET or the
 * speaking share falls under PLAYBACK_CLEAR_SPEAKING (a hysteresis, so it does not flicker).
 *
 * "Quiet" is relative to how loud this mic usually is while sounding (a slow average), so a
 * soft voice and a loud one are judged alike; under PLAYBACK_FLOOR_RMS is always quiet.
 *
 * A flag only: it changes no counted time. The numbers are first guesses, to be tuned on the
 * clips the flags save. Pure, so it is unit tested. Run: `npm test`.
 */

/** How often the mic level is read. */
export const PLAYBACK_FRAME_MS = 100;
/** The stretch judged: a song is still playing a minute in; a spoken turn rarely is. */
export const PLAYBACK_WINDOW_MS = 60_000;
/** Less than this share of quiet frames over the window = no gaps = not a person speaking. */
export const PLAYBACK_MAX_QUIET = 0.08;
/** A raised flag clears once the quiet share is back to this. */
export const PLAYBACK_CLEAR_QUIET = 0.15;
/** LiveKit must have counted the person as speaking for this share of the window (it is talking time at stake). */
export const PLAYBACK_MIN_SPEAKING = 0.8;
/** A raised flag clears once the speaking share is under this. */
export const PLAYBACK_CLEAR_SPEAKING = 0.5;
/** A frame under this share of the mic's usual sounding level is a gap. */
export const PLAYBACK_GAP_RATIO = 0.3;
/** Always quiet under this (about -50 dBFS). */
export const PLAYBACK_FLOOR_RMS = 0.003;
/** How fast the usual sounding level follows the mic (per sounding frame): about 5 s. */
export const PLAYBACK_LEVEL_FOLLOW = 0.02;
/** Frames further apart than this (a throttled or frozen page) are not one look: start over. */
export const PLAYBACK_MAX_FRAME_GAP_MS = 500;
/** The window counts as full when its frames reach back this close to its start. */
const WINDOW_SLACK_MS = PLAYBACK_MAX_FRAME_GAP_MS;

export interface PlaybackFrame {
  at: number;
  quiet: boolean;
  speaking: boolean;
}

export interface PlaybackState {
  frames: PlaybackFrame[];
  /** The mic's usual level while sounding; null until it has sounded. */
  level: number | null;
  /** Since when the stretch is flagged; null: not flagged. */
  flaggedSince: number | null;
}

export const NO_PLAYBACK: PlaybackState = { frames: [], level: null, flaggedSince: null };

export interface PlaybackLook {
  now: number;
  /** The mic's level over the last moments (RMS, 0..1). */
  rms: number;
  /** LiveKit counts the person as speaking. */
  speaking: boolean;
}

/** The quiet and speaking shares of the window's frames. */
export function sharesOf(frames: readonly PlaybackFrame[]): { quiet: number; speaking: number } {
  if (frames.length === 0) return { quiet: 1, speaking: 0 };
  return {
    quiet: frames.filter((f) => f.quiet).length / frames.length,
    speaking: frames.filter((f) => f.speaking).length / frames.length,
  };
}

export function nextPlayback(prev: PlaybackState, look: PlaybackLook): PlaybackState {
  const last = prev.frames[prev.frames.length - 1];
  // Not one continuous look: nothing can be said about the time in between.
  const base = last && look.now - last.at > PLAYBACK_MAX_FRAME_GAP_MS ? NO_PLAYBACK : prev;
  const sounding = look.rms >= PLAYBACK_FLOOR_RMS;
  const quiet = !sounding || (base.level !== null && look.rms < base.level * PLAYBACK_GAP_RATIO);
  // The usual level follows the frames that are not gaps.
  const level = quiet ? base.level : base.level === null ? look.rms : base.level + (look.rms - base.level) * PLAYBACK_LEVEL_FOLLOW;
  const frames = [...base.frames.filter((f) => look.now - f.at < PLAYBACK_WINDOW_MS), { at: look.now, quiet, speaking: look.speaking }];
  const full = look.now - frames[0].at >= PLAYBACK_WINDOW_MS - WINDOW_SLACK_MS;
  const { quiet: quietShare, speaking: speakingShare } = sharesOf(frames);
  if (base.flaggedSince !== null) {
    const cleared = quietShare >= PLAYBACK_CLEAR_QUIET || speakingShare < PLAYBACK_CLEAR_SPEAKING;
    return { frames, level, flaggedSince: cleared ? null : base.flaggedSince };
  }
  const raised = full && quietShare < PLAYBACK_MAX_QUIET && speakingShare >= PLAYBACK_MIN_SPEAKING;
  return { frames, level, flaggedSince: raised ? frames[0].at : null };
}

/** RMS of a block of samples (-1..1). */
export function rmsOf(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  const sumSq = Array.from(samples).reduce((sum, v) => sum + v * v, 0);
  return Math.sqrt(sumSq / samples.length);
}
