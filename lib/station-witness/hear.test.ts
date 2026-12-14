/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The station's `hear` tracker (the manager's audio arrives) and the getStats timeout. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { HEAR_STALL_MS, TALK_SAMPLE_MS, createHearTracker, settleWithin } from "./decisions";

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
