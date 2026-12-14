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

describe("frame advanced", () => {
  it("the first sample proves nothing", () => {
    assert.equal(frameAdvanced(null, MARK), false);
  });

  it("any counter moving is a new frame", () => {
    assert.equal(frameAdvanced(MARK, { ...MARK, time: LATER_TIME_S }), true);
    assert.equal(frameAdvanced(MARK, { ...MARK, frames: FRAMES + 1 }), true);
    assert.equal(frameAdvanced(MARK, { ...MARK, callbacks: CALLBACKS + 1 }), true);
  });

  it("nothing moved: a frozen frame", () => {
    assert.equal(frameAdvanced(MARK, { ...MARK }), false);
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
