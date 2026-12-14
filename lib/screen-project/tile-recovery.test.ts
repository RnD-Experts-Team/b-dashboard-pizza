/**
 * A station tile's own recovery: the connect retry schedule and the media self-heal. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MEDIA_STALL_MS,
  RETRY_DELAYS_MS,
  RETRY_STEADY_MS,
  SELF_HEAL_COOLDOWN_MS,
  createMediaStallTracker,
  retryDelayMs,
  selfHealAllowed,
  type MediaLook,
  type MediaStallTracker,
} from "./tile-recovery";

const T = 1_000_000;
const STEP_MS = 1_000;
const TWO_S = 2_000;
const FIVE_S = 5_000;
const TEN_S = 10_000;
const THIRTY_S = 30_000;
/** Failed attempts in a row: 1..6. */
const FAILURE_COUNT = 6;
const FAILURES = Array.from({ length: FAILURE_COUNT }, (_, i) => i + 1);
const FRACTION = 1.7;
/** Most of the stall window: not enough yet. */
const ALMOST_MS = MEDIA_STALL_MS - FIVE_S;
const LONG_MS = MEDIA_STALL_MS + MEDIA_STALL_MS + MEDIA_STALL_MS;

/** Connected, camera and mic on, video reported as not arriving, audio not listed. */
function look(now: number, over: Partial<MediaLook> = {}): MediaLook {
  return { now, connected: true, cameraOn: true, micOn: true, videoArrives: false, audioArrives: undefined, ...over };
}

/** Feeds one look per second over [from, to]; returns what came back that was not null. */
function run(tracker: MediaStallTracker, from: number, to: number, over: Partial<MediaLook> = {}) {
  const times = Array.from({ length: Math.floor((to - from) / STEP_MS) + 1 }, (_, i) => from + i * STEP_MS);
  return times.flatMap((at) => {
    const media = tracker.sample(look(at, over));
    return media ? [{ at, media }] : [];
  });
}

describe("connect retry schedule", () => {
  it("waits 2 s, 5 s, 10 s, then 30 s every time", () => {
    assert.deepEqual(RETRY_DELAYS_MS, [TWO_S, FIVE_S, TEN_S]);
    assert.equal(RETRY_STEADY_MS, THIRTY_S);
    assert.deepEqual(FAILURES.map(retryDelayMs), [TWO_S, FIVE_S, TEN_S, THIRTY_S, THIRTY_S, THIRTY_S]);
  });

  it("treats zero or a fraction as the first failure", () => {
    assert.equal(retryDelayMs(0), TWO_S);
    assert.equal(retryDelayMs(FRACTION), TWO_S);
  });
});

describe("media stall tracker", () => {
  it("reports video after 20 s of 'not arriving' without a break, then starts over", () => {
    const tracker = createMediaStallTracker();
    const secondAt = T + MEDIA_STALL_MS + STEP_MS + MEDIA_STALL_MS;
    assert.deepEqual(run(tracker, T, secondAt + FIVE_S), [
      { at: T + MEDIA_STALL_MS, media: "video" },
      { at: secondAt, media: "video" },
    ]);
  });

  it("one 'arrives' report breaks the stretch", () => {
    const tracker = createMediaStallTracker();
    const breakAt = T + ALMOST_MS + STEP_MS;
    const restart = breakAt + STEP_MS;
    assert.deepEqual(run(tracker, T, T + ALMOST_MS), []);
    assert.equal(tracker.sample(look(breakAt, { videoArrives: true })), null);
    assert.deepEqual(run(tracker, restart, restart + MEDIA_STALL_MS - STEP_MS), []);
    assert.deepEqual(tracker.sample(look(restart + MEDIA_STALL_MS)), "video");
  });

  it("an unknown report, a disconnect or the camera off break it too", () => {
    const breakers: Partial<MediaLook>[] = [{ videoArrives: undefined }, { connected: false }, { cameraOn: false }];
    breakers.forEach((breaker) => {
      const tracker = createMediaStallTracker();
      const breakAt = T + ALMOST_MS + STEP_MS;
      const restart = breakAt + STEP_MS;
      run(tracker, T, T + ALMOST_MS);
      tracker.sample(look(breakAt, breaker));
      assert.deepEqual(run(tracker, restart, restart + MEDIA_STALL_MS - STEP_MS), [], JSON.stringify(breaker));
    });
  });

  it("never reports media the page does not send, or that the station does not list", () => {
    assert.deepEqual(run(createMediaStallTracker(), T, T + LONG_MS, { cameraOn: false }), []);
    assert.deepEqual(run(createMediaStallTracker(), T, T + LONG_MS, { videoArrives: undefined, micOn: false, audioArrives: false }), []);
  });

  it("reports audio from the `hear` map while the mic is on", () => {
    const tracker = createMediaStallTracker();
    assert.deepEqual(run(tracker, T, T + MEDIA_STALL_MS, { videoArrives: true, audioArrives: false }), [
      { at: T + MEDIA_STALL_MS, media: "audio" },
    ]);
  });
});

describe("self-heal cooldown", () => {
  it("allows the first heal, then one per 2 minutes", () => {
    assert.equal(selfHealAllowed(null, T), true);
    assert.equal(selfHealAllowed(T, T + SELF_HEAL_COOLDOWN_MS - 1), false);
    assert.equal(selfHealAllowed(T, T + SELF_HEAL_COOLDOWN_MS), true);
  });
});
