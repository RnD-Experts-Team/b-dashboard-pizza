/** A face on camera whose time is not being counted, and why. Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { liveTotals } from "./live-totals";
import {
  NOT_COUNTING_MIN_SECONDS,
  NOT_COUNTING_WINDOW_MS,
  lostOf,
  notCountingNow,
  reasonsOf,
  withSample,
  type CountSample,
  type LostReason,
  type LostReasons,
} from "./not-counting";

const SECOND_MS = 1_000;
const TICKS = 20;
const HOUR = 3_600;
const PRESENT = 2_000;
const NO_FACE = 300;
const CAMERA_OFF = 100;
const START_CONNECTED = 500;
const UNCONFIRMED = 120;
const BLOCKED = 60;
const HELD = 45;
const STILL = 90;
const NONE: LostReasons = { unconfirmed: 0, blocked: 0, controlsOff: 0, still: 0 };

/** One sample a second for TICKS seconds; `perSecond` of each connected second is lost to `reason`. */
const run = (reason: LostReason, perSecond: number): CountSample[] =>
  Array.from({ length: TICKS }, (_, i) => i).reduce<CountSample[]>(
    (samples, i) => withSample(samples, { at: i * SECOND_MS, connected: START_CONNECTED + i, reasons: { ...NONE, [reason]: i * perSecond } }),
    [],
  );

describe("not counting", () => {
  it("lost time is connected time that is neither present nor one of the camera's own reasons", () => {
    const parts = { connected: HOUR, present: PRESENT, noFace: NO_FACE, covered: 0, unverified: 0, cameraOff: CAMERA_OFF };
    assert.equal(lostOf(parts), HOUR - PRESENT - NO_FACE - CAMERA_OFF);
    assert.equal(lostOf({ ...parts, present: HOUR }), 0);
  });

  it("the reasons: what the station proved, and the rest (plus what is held back now) is a still picture", () => {
    const lost = UNCONFIRMED + BLOCKED + STILL;
    const all = {
      ...liveTotals([]),
      connected: HOUR,
      present: HOUR - lost,
      presentUnconfirmed: UNCONFIRMED,
      presentBlocked: BLOCKED,
    };
    assert.deepEqual(reasonsOf(all, { present: all.present - HELD }), {
      unconfirmed: UNCONFIRMED,
      blocked: BLOCKED,
      controlsOff: 0,
      still: STILL + HELD,
    });
    assert.deepEqual(reasonsOf({ ...liveTotals([]), connected: HOUR, present: HOUR }, { present: HOUR }), NONE);
  });

  it("every connected second lost: not being counted, for the reason that grew", () => {
    assert.equal(notCountingNow(run("unconfirmed", 1)), "unconfirmed");
    assert.equal(notCountingNow(run("still", 1)), "still");
    assert.equal(notCountingNow(run("blocked", 1)), "blocked");
  });

  it("nothing lost: counted", () => {
    assert.equal(notCountingNow(run("unconfirmed", 0)), null);
  });

  it("too little connected time yet: nothing is said", () => {
    assert.equal(notCountingNow(run("still", 1).slice(0, NOT_COUNTING_MIN_SECONDS)), null);
    assert.equal(notCountingNow([]), null);
  });

  it("only the last window is looked at, and a connected total that went down starts over", () => {
    const old: CountSample = { at: 0, connected: 0, reasons: NONE };
    const later = withSample([old], { at: NOT_COUNTING_WINDOW_MS + SECOND_MS, connected: HOUR, reasons: NONE });
    assert.equal(later.length, 1);
    const reset = withSample(run("still", 1), { at: TICKS * SECOND_MS, connected: 0, reasons: NONE });
    assert.equal(reset.length, 1);
  });

  it("held time given back when the picture moves is not a new shift: the look continues", () => {
    const held = run("still", 1);
    const moved = withSample(held, { at: TICKS * SECOND_MS, connected: START_CONNECTED + TICKS, reasons: NONE });
    assert.equal(moved.length, held.length + 1);
    assert.equal(notCountingNow(moved), null);
  });
});
