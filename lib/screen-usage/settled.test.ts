/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The settled live counter (contract 2 §C). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkingMinutes, settledDrops, shownOf } from "./settled";

const SHIFT = 1_765_000_000_000;

describe("settled counter", () => {
  it("shows the server's present and talking; nothing without a shift", () => {
    const totals = { connected: 600, present: 420, talking: 60, present_blocked: 0, talking_unheard: 0, present_controls_off: 0 };
    assert.deepEqual(shownOf({ since: SHIFT, until: SHIFT + 600_000, totals }), { since: SHIFT, present: 420, talking: 60 });
    assert.deepEqual(shownOf(null), { since: null, present: 0, talking: 0 });
  });

  it("reports a number that went down for the same shift", () => {
    const prev = { since: SHIFT, present: 420, talking: 60 };
    assert.deepEqual(settledDrops(prev, { since: SHIFT, present: 410, talking: 60 }), [
      { measure: "present", shown: 420, server: 410 },
    ]);
    assert.deepEqual(settledDrops(prev, { since: SHIFT, present: 420, talking: 61 }), []);
  });

  it("a new shift, or no shift, starts over", () => {
    const prev = { since: SHIFT, present: 420, talking: 60 };
    assert.deepEqual(settledDrops(prev, { since: SHIFT + 1, present: 0, talking: 0 }), []);
    assert.deepEqual(settledDrops(null, { since: SHIFT, present: 0, talking: 0 }), []);
    assert.deepEqual(settledDrops({ since: null, present: 0, talking: 0 }, { since: null, present: 0, talking: 0 }), []);
  });

  it("counts the minutes still being checked, from one minute on", () => {
    assert.equal(checkingMinutes(SHIFT, SHIFT + 59_999), 0);
    assert.equal(checkingMinutes(SHIFT, SHIFT + 60_000), 1);
    assert.equal(checkingMinutes(SHIFT, SHIFT + 61_000), 2);
    assert.equal(checkingMinutes(SHIFT, SHIFT - 5_000), 0);
  });
});
