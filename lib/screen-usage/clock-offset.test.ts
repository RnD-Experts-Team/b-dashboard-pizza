/**
 * The clock offset sent with usage and witness pushes (`clock_offset_ms`). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CLOCK_OFFSET_MAX_AGE_MS,
  CLOCK_OFFSET_SAMPLES,
  DATE_HEADER_HALF_SECOND_MS,
  bestSample,
  freshClockOffset,
  offsetFromDateHeader,
  withSample,
  type RoundTripSample,
} from "./clock-offset";

/** 2026-12-14 12:00:00 UTC, a whole second as a Date header carries it. */
const SERVER_AT = Date.parse("2026-12-14T12:00:00Z");
const DATE_HEADER = new Date(SERVER_AT).toUTCString();
/** The page's clock runs 67 s behind the server's. */
const PAGE_BEHIND_MS = 67_000;
const ROUND_TRIP_MS = 200;
const HALF_TRIP_MS = 100;
const FRACTION_MS = 0.4;
const SLOW_MS = 5_000;
const FAST_MS = 80;
const EXTRA_SAMPLES = 3;
const SECOND = 2;
const THIRD = 3;

function sample(offsetMs: number, roundTripMs: number, measuredAt: number): RoundTripSample {
  return { offsetMs, roundTripMs, measuredAt };
}

describe("freshClockOffset (manager page)", () => {
  const measuredAt = SERVER_AT;

  it("sends a measurement younger than 10 minutes, rounded", () => {
    assert.equal(freshClockOffset({ ms: PAGE_BEHIND_MS + FRACTION_MS, measuredAt }, measuredAt), PAGE_BEHIND_MS);
    assert.equal(freshClockOffset({ ms: -PAGE_BEHIND_MS, measuredAt }, measuredAt + CLOCK_OFFSET_MAX_AGE_MS), -PAGE_BEHIND_MS);
  });

  it("sends nothing when never measured, too old, from the future or not a number", () => {
    assert.equal(freshClockOffset(null, measuredAt), undefined);
    assert.equal(freshClockOffset({ ms: PAGE_BEHIND_MS, measuredAt }, measuredAt + CLOCK_OFFSET_MAX_AGE_MS + 1), undefined);
    assert.equal(freshClockOffset({ ms: PAGE_BEHIND_MS, measuredAt }, measuredAt - 1), undefined);
    assert.equal(freshClockOffset({ ms: Number.NaN, measuredAt }, measuredAt), undefined);
  });
});

describe("offsetFromDateHeader (station page)", () => {
  it("is Date + 500 ms minus the request's midpoint", () => {
    const start = SERVER_AT - PAGE_BEHIND_MS;
    const got = offsetFromDateHeader(DATE_HEADER, start, start + ROUND_TRIP_MS);
    assert.deepEqual(got, {
      offsetMs: PAGE_BEHIND_MS + DATE_HEADER_HALF_SECOND_MS - HALF_TRIP_MS,
      roundTripMs: ROUND_TRIP_MS,
      measuredAt: start + ROUND_TRIP_MS,
    });
  });

  it("is nothing without a readable header or with times out of order", () => {
    assert.equal(offsetFromDateHeader(null, SERVER_AT, SERVER_AT), null);
    assert.equal(offsetFromDateHeader("not a date", SERVER_AT, SERVER_AT), null);
    assert.equal(offsetFromDateHeader(DATE_HEADER, SERVER_AT, SERVER_AT - 1), null);
  });
});

describe("offset selection (station page)", () => {
  it("keeps the last 10 measurements", () => {
    const many = Array.from({ length: CLOCK_OFFSET_SAMPLES + EXTRA_SAMPLES }, (_, i) => sample(i, ROUND_TRIP_MS, i));
    const kept = many.reduce<RoundTripSample[]>(withSample, []);
    assert.equal(kept.length, CLOCK_OFFSET_SAMPLES);
    assert.deepEqual(kept, many.slice(EXTRA_SAMPLES));
  });

  it("picks the shortest round trip: a push that waited in a stalled server does not win", () => {
    const [first, second, third] = [1, SECOND, THIRD];
    const stalled = sample(PAGE_BEHIND_MS, SLOW_MS + PAGE_BEHIND_MS, first);
    const quick = sample(0, FAST_MS, second);
    const normal = sample(1, ROUND_TRIP_MS, third);
    assert.equal(bestSample([stalled, quick, normal]), quick);
  });

  it("the newest of equal round trips; nothing when empty", () => {
    const older = sample(0, FAST_MS, 1);
    const newer = sample(1, FAST_MS, SECOND);
    assert.equal(bestSample([older, newer]), newer);
    assert.equal(bestSample([]), null);
  });
});
