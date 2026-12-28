/** Suspected playback: music has no gaps, speech does. Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NO_PLAYBACK,
  PLAYBACK_FRAME_MS,
  PLAYBACK_MAX_FRAME_GAP_MS,
  PLAYBACK_WINDOW_MS,
  nextPlayback,
  rmsOf,
  sharesOf,
  type PlaybackState,
} from "./playback";

const LOUD = 0.1;
const SILENT = 0;
const WINDOW_FRAMES = PLAYBACK_WINDOW_MS / PLAYBACK_FRAME_MS;
const TWO_WINDOWS = WINDOW_FRAMES + WINDOW_FRAMES;
const SPEECH_PERIOD = 10;
const SPEECH_QUIET_FRAMES = 2;
const SONG_PERIOD = 100;
const HALF = 0.5;
const SAMPLE = 0.5;

interface Sound {
  rms: number;
  speaking: boolean;
}

/** Feeds one frame every PLAYBACK_FRAME_MS from `start`, what each sounds like given by `sound(i)`. */
const feed = (state: PlaybackState, count: number, start: number, sound: (i: number) => Sound): PlaybackState =>
  Array.from({ length: count }, (_, i) => i).reduce(
    (s, i) => nextPlayback(s, { now: start + i * PLAYBACK_FRAME_MS, ...sound(i) }),
    state,
  );

const music = (): Sound => ({ rms: LOUD, speaking: true });
/** Two quiet frames in every ten: the gaps between words. */
const speech = (i: number): Sound => ({ rms: i % SPEECH_PERIOD < SPEECH_QUIET_FRAMES ? SILENT : LOUD, speaking: true });

describe("suspected playback", () => {
  it("a minute of sound with no gaps is flagged, back-dated to where it began", () => {
    const short = feed(NO_PLAYBACK, WINDOW_FRAMES - SPEECH_PERIOD, 0, music);
    assert.equal(short.flaggedSince, null);
    assert.equal(feed(NO_PLAYBACK, WINDOW_FRAMES, 0, music).flaggedSince, 0);
  });

  it("speech, with its gaps between words, is never flagged however long it runs", () => {
    assert.equal(feed(NO_PLAYBACK, TWO_WINDOWS, 0, speech).flaggedSince, null);
  });

  it("a song with a short break now and then is still flagged", () => {
    const song = (i: number): Sound => ({ rms: i % SONG_PERIOD === 0 ? SILENT : LOUD, speaking: true });
    assert.notEqual(feed(NO_PLAYBACK, WINDOW_FRAMES, 0, song).flaggedSince, null);
  });

  it("sound LiveKit did not count as speaking is not flagged: no talking time is at stake", () => {
    const uncounted = (): Sound => ({ rms: LOUD, speaking: false });
    assert.equal(feed(NO_PLAYBACK, TWO_WINDOWS, 0, uncounted).flaggedSince, null);
  });

  it("a gap is judged against the mic's own usual level, loud or soft", () => {
    const soft = LOUD * HALF * HALF;
    const softSpeech = (i: number): Sound => ({ rms: i % SPEECH_PERIOD < SPEECH_QUIET_FRAMES ? soft * HALF * HALF : soft, speaking: true });
    assert.equal(feed(NO_PLAYBACK, TWO_WINDOWS, 0, softSpeech).flaggedSince, null);
  });

  it("a raised flag stays while the music plays and clears once speech takes over", () => {
    const flagged = feed(NO_PLAYBACK, WINDOW_FRAMES, 0, music);
    const still = feed(flagged, SPEECH_PERIOD, PLAYBACK_WINDOW_MS, music);
    assert.equal(still.flaggedSince, 0);
    const after = feed(still, WINDOW_FRAMES, PLAYBACK_WINDOW_MS + SPEECH_PERIOD * PLAYBACK_FRAME_MS, speech);
    assert.equal(after.flaggedSince, null);
  });

  it("a throttled or frozen page starts the look over", () => {
    const almost = feed(NO_PLAYBACK, WINDOW_FRAMES - 1, 0, music);
    const late = (WINDOW_FRAMES - 1) * PLAYBACK_FRAME_MS + PLAYBACK_MAX_FRAME_GAP_MS + 1;
    const woke = nextPlayback(almost, { now: late, rms: LOUD, speaking: true });
    assert.equal(woke.flaggedSince, null);
    assert.equal(woke.frames.length, 1);
  });
});

describe("shares and rms", () => {
  it("no frames: all quiet, none speaking", () => {
    assert.deepEqual(sharesOf([]), { quiet: 1, speaking: 0 });
  });
  it("rms of a block", () => {
    assert.equal(rmsOf(new Float32Array([SAMPLE, -SAMPLE, SAMPLE, -SAMPLE])), SAMPLE);
    assert.equal(rmsOf(new Float32Array(0)), 0);
  });
});
