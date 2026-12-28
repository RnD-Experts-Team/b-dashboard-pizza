/** A face on camera whose time is not being counted. Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NOT_COUNTING_MIN_SECONDS, NOT_COUNTING_WINDOW_MS, lostOf, notCountingNow, withSample, type CountSample } from "./not-counting";

const SECOND_MS = 1_000;
const TICKS = 20;
const HOUR = 3_600;
const PRESENT = 2_000;
const NO_FACE = 300;
const CAMERA_OFF = 100;
const START_CONNECTED = 500;

/** One sample a second for TICKS seconds; `lostPerSecond` of each connected second is lost. */
const run = (lostPerSecond: number): CountSample[] =>
  Array.from({ length: TICKS }, (_, i) => i).reduce<CountSample[]>(
    (samples, i) => withSample(samples, { at: i * SECOND_MS, connected: START_CONNECTED + i, lost: i * lostPerSecond }),
    [],
  );

describe("not counting", () => {
  it("lost time is connected time that is neither present nor one of the camera's own reasons", () => {
    const parts = { connected: HOUR, present: PRESENT, noFace: NO_FACE, covered: 0, unverified: 0, cameraOff: CAMERA_OFF };
    assert.equal(lostOf(parts), HOUR - PRESENT - NO_FACE - CAMERA_OFF);
    assert.equal(lostOf({ ...parts, present: HOUR }), 0);
  });

  it("every connected second lost: not being counted", () => {
    assert.equal(notCountingNow(run(1)), true);
  });

  it("nothing lost: counted", () => {
    assert.equal(notCountingNow(run(0)), false);
  });

  it("too little connected time yet: nothing is said", () => {
    const few = run(1).slice(0, NOT_COUNTING_MIN_SECONDS);
    assert.equal(notCountingNow(few), false);
    assert.equal(notCountingNow([]), false);
  });

  it("only the last window is looked at, and a total that went down starts over", () => {
    const old: CountSample = { at: 0, connected: 0, lost: 0 };
    const later = withSample([old], { at: NOT_COUNTING_WINDOW_MS + SECOND_MS, connected: HOUR, lost: HOUR });
    assert.equal(later.length, 1);
    const reset = withSample(run(1), { at: TICKS * SECOND_MS, connected: 0, lost: 0 });
    assert.equal(reset.length, 1);
  });
});
