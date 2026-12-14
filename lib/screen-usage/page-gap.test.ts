/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The sleep / frozen-page watchdog's rules. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PAGE_GAP_MS, PAGE_TICK_MS, aliveUntil, continuationAfterGap, gapStep } from "./page-gap";

const TICK = 1_000_000;
const AN_HOUR_MS = 3_600_000;
const A_MINUTE_MS = 60_000;
/** Less than one tick after the last one. */
const WITHIN_A_TICK_MS = 800;

describe("page gap", () => {
  it("ticks up to 5 s apart are no gap (a throttled hidden tab still ticks every second)", () => {
    assert.deepEqual(gapStep(TICK, TICK + PAGE_TICK_MS), { gap: false });
    assert.deepEqual(gapStep(TICK, TICK + PAGE_GAP_MS), { gap: false });
    assert.deepEqual(gapStep(null, TICK), { gap: false });
  });

  it("more than 5 s: cut at the last tick + 1 s, however long the sleep", () => {
    assert.deepEqual(gapStep(TICK, TICK + PAGE_GAP_MS + 1), { gap: true, cutAt: TICK + PAGE_TICK_MS });
    assert.deepEqual(gapStep(TICK, TICK + AN_HOUR_MS), { gap: true, cutAt: TICK + PAGE_TICK_MS });
  });

  it("alive until now, or the cut after a gap (a disconnect found on waking ends before the sleep)", () => {
    assert.equal(aliveUntil(TICK, TICK + WITHIN_A_TICK_MS), TICK + WITHIN_A_TICK_MS);
    assert.equal(aliveUntil(TICK, TICK + A_MINUTE_MS), TICK + PAGE_TICK_MS);
    assert.equal(aliveUntil(null, TICK), TICK);
  });

  it("after a gap: the camera reopens unverified, speak and liveness stay closed, the rest continue", () => {
    assert.deepEqual(continuationAfterGap("camera", "visible"), { reopen: true, state: "unverified" });
    assert.deepEqual(continuationAfterGap("speak", null), { reopen: false });
    assert.deepEqual(continuationAfterGap("liveness", "static"), { reopen: false });
    assert.deepEqual(continuationAfterGap("control", null), { reopen: false });
    assert.deepEqual(continuationAfterGap("session", null), { reopen: true, state: null });
    assert.deepEqual(continuationAfterGap("mic", "open"), { reopen: true, state: "open" });
    assert.deepEqual(continuationAfterGap("tab", "hidden"), { reopen: true, state: "hidden" });
  });
});
