/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * Live, fresh camera frames (present needs a face in them). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FRAME_STALE_MS, frameAdvanced, isFrameFresh } from "./frame-fresh";

const NOW = 1_000_000;
const TIME_S = 12.5;
const LATER_TIME_S = 12.6;
const FRAMES = 300;
const CALLBACKS = 40;
const ONE_SAMPLE_AGO_MS = 1_000;
const MARK = { time: TIME_S, frames: FRAMES, callbacks: CALLBACKS };
/** The real-browser measurement: currentTime ran on, both frame counters stood still. */
const MEASURED = { time: 3.5, frames: 40, callbacks: 38 };
const MEASURED_LATER_TIME_S = 7.5;

describe("frame advanced", () => {
  it("the first sample proves nothing", () => {
    assert.equal(frameAdvanced(null, MARK), false);
  });

  it("either frame counter growing is a new frame", () => {
    assert.equal(frameAdvanced(MARK, { ...MARK, frames: FRAMES + 1 }), true);
    assert.equal(frameAdvanced(MARK, { ...MARK, callbacks: CALLBACKS + 1 }), true);
  });

  it("nothing moved: a frozen frame", () => {
    assert.equal(frameAdvanced(MARK, { ...MARK }), false);
  });

  it("currentTime running on with no new frame is NOT a new frame (Chromium MediaStream video)", () => {
    // Measured: currentTime 3.5 -> 7.5 s while totalVideoFrames stayed 40 and the rVFC calls stayed 38.
    assert.equal(frameAdvanced(MEASURED, { ...MEASURED, time: MEASURED_LATER_TIME_S }), false);
  });

  it("one counter is enough; a counter the browser lacks proves nothing", () => {
    const noQuality = { time: TIME_S, frames: null, callbacks: CALLBACKS };
    assert.equal(frameAdvanced(noQuality, { ...noQuality, time: LATER_TIME_S }), false);
    assert.equal(frameAdvanced(noQuality, { ...noQuality, callbacks: CALLBACKS + 1 }), true);
    const noCallbacks = { time: TIME_S, frames: FRAMES, callbacks: null };
    assert.equal(frameAdvanced(noCallbacks, { ...noCallbacks, time: LATER_TIME_S }), false);
    assert.equal(frameAdvanced(noCallbacks, { ...noCallbacks, frames: FRAMES + 1 }), true);
  });

  it("only without any frame counter: currentTime moving is the fallback", () => {
    const bare = { time: TIME_S, frames: null, callbacks: null };
    assert.equal(frameAdvanced(bare, { ...bare, time: LATER_TIME_S }), true);
    assert.equal(frameAdvanced(bare, { ...bare }), false);
  });
});

describe("frame fresh", () => {
  const live = { ended: false, muted: false, lastAdvanceAt: NOW - ONE_SAMPLE_AGO_MS, now: NOW };

  it("a live track whose frame advanced recently", () => {
    assert.equal(isFrameFresh(live), true);
    assert.equal(isFrameFresh({ ...live, lastAdvanceAt: NOW - FRAME_STALE_MS }), true);
  });

  it("stale, never advanced, muted or ended: can't tell", () => {
    assert.equal(isFrameFresh({ ...live, lastAdvanceAt: NOW - FRAME_STALE_MS - 1 }), false);
    assert.equal(isFrameFresh({ ...live, lastAdvanceAt: null }), false);
    assert.equal(isFrameFresh({ ...live, muted: true }), false);
    assert.equal(isFrameFresh({ ...live, ended: true }), false);
  });
});
