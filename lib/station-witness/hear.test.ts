/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The station's `hear` tracker (the manager's audio arrives) and the getStats timeout. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { HEAR_MAX_POLL_GAP_MS, HEAR_STALL_MS, TALK_SAMPLE_MS, audioArriving, createHearTracker, settleWithin } from "./decisions";

const T = 1_000_000;
const SECOND_POLL = T + TALK_SAMPLE_MS;
const THIRD_POLL = SECOND_POLL + TALK_SAMPLE_MS;
const SHORT_TIMEOUT_MS = 5;
const LONG_TIMEOUT_MS = 1_000;
const FALLBACK = -1;
const ANSWER = 7;

describe("hear tracker", () => {
  it("opens at the first poll whose samples advanced, whatever the level", () => {
    const hear = createHearTracker();
    assert.deepEqual(hear.sample(T, false), []);
    assert.deepEqual(hear.sample(T + TALK_SAMPLE_MS, true), [{ type: "open", at: T + TALK_SAMPLE_MS }]);
    assert.deepEqual(hear.sample(THIRD_POLL, true), []);
    assert.equal(hear.isOpen(), true);
  });

  it("a poll or two without growth ends nothing; a stall closes back-dated to the last advancing poll", () => {
    const hear = createHearTracker();
    hear.sample(T, true);
    assert.deepEqual(hear.sample(T + TALK_SAMPLE_MS, false), []);
    assert.deepEqual(hear.sample(T + HEAR_STALL_MS, false), []);
    assert.deepEqual(hear.sample(T + HEAR_STALL_MS + TALK_SAMPLE_MS, false), [{ type: "close", at: T }]);
    assert.equal(hear.isOpen(), false);
  });

  it("no longer received (unsubscribed, muted, no stats): closes at once, at the last advancing poll", () => {
    const hear = createHearTracker();
    hear.sample(T, true);
    hear.sample(T + TALK_SAMPLE_MS, true);
    assert.deepEqual(hear.sample(THIRD_POLL, null), [{ type: "close", at: T + TALK_SAMPLE_MS }]);
  });

  it("end (the manager left, pagehide) closes at the last advancing poll; nothing open, nothing to close", () => {
    const hear = createHearTracker();
    assert.deepEqual(hear.end(), []);
    hear.sample(T, true);
    assert.deepEqual(hear.end(), [{ type: "close", at: T }]);
    assert.deepEqual(hear.end(), []);
  });
});

describe("hear tracker across a gap between polls", () => {
  it("a station that slept: the stretch closes at the last advancing poll before the gap, the wake poll is a baseline", () => {
    const hear = createHearTracker();
    hear.sample(T, true);
    hear.sample(SECOND_POLL, true);
    // The PC slept; the first poll after waking shows growth, but that growth spans the gap.
    assert.deepEqual(hear.sample(SECOND_POLL + HEAR_MAX_POLL_GAP_MS + 1, true), [{ type: "close", at: SECOND_POLL }]);
    assert.equal(hear.isOpen(), false);
    const nextPoll = SECOND_POLL + HEAR_MAX_POLL_GAP_MS + 1 + TALK_SAMPLE_MS;
    assert.deepEqual(hear.sample(nextPoll, true), [{ type: "open", at: nextPoll }]);
  });

  it("polls up to the limit apart are one look", () => {
    const hear = createHearTracker();
    hear.sample(T, true);
    assert.deepEqual(hear.sample(T + HEAR_MAX_POLL_GAP_MS, true), []);
    assert.equal(hear.isOpen(), true);
  });

  it("closed before the gap, nothing opens on the wake poll", () => {
    const hear = createHearTracker();
    hear.sample(T, false);
    assert.deepEqual(hear.sample(T + HEAR_MAX_POLL_GAP_MS + 1, true), []);
    assert.equal(hear.isOpen(), false);
  });
});

describe("audio arriving (hear)", () => {
  const counters = (packets: number | undefined, samples: number, concealed: number | undefined) => ({
    totalAudioEnergy: 1,
    totalSamplesDuration: 10,
    totalSamplesReceived: samples,
    ...(packets === undefined ? {} : { packetsReceived: packets }),
    ...(concealed === undefined ? {} : { concealedSamples: concealed }),
  });

  it("packets and real (not concealed) samples both grew: arriving", () => {
    assert.equal(audioArriving(counters(100, 48_000, 0), counters(105, 52_800, 0)), true);
  });

  it("packets stopped, the decoder conceals: totalSamplesReceived grows but nothing arrives", () => {
    assert.equal(audioArriving(counters(100, 48_000, 0), counters(100, 52_800, 4_800)), false);
  });

  it("packets grew but every new sample was concealed: not arriving", () => {
    assert.equal(audioArriving(counters(100, 48_000, 0), counters(101, 52_800, 4_800)), false);
  });

  it("a missing counter, or no previous poll, is not arriving", () => {
    assert.equal(audioArriving(counters(undefined, 48_000, 0), counters(undefined, 52_800, 0)), false);
    assert.equal(audioArriving(counters(100, 48_000, undefined), counters(105, 52_800, undefined)), false);
    assert.equal(audioArriving(null, counters(105, 52_800, 0)), false);
    assert.equal(audioArriving(counters(100, 48_000, 0), null), false);
  });
});

describe("settle within", () => {
  it("a getStats that never settles gives the fallback after the timeout", async () => {
    const never = new Promise<number>(() => {});
    assert.equal(await settleWithin(never, SHORT_TIMEOUT_MS, FALLBACK), FALLBACK);
  });

  it("an answer in time is passed on; a rejection is the fallback", async () => {
    assert.equal(await settleWithin(Promise.resolve(ANSWER), LONG_TIMEOUT_MS, FALLBACK), ANSWER);
    assert.equal(await settleWithin(Promise.reject(new Error("x")), LONG_TIMEOUT_MS, FALLBACK), FALLBACK);
  });
});
