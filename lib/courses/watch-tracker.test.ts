/**
 * Sending progress safely: the backoff schedule, which failures stop / drop / retry,
 * and the unsent stretches kept on the device. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  WatchTracker,
  backoffDelayMs,
  classifyFailure,
  loadUnsent,
  progressStorageKey,
  saveUnsent,
} from "./watch-tracker";

const memory = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
};

describe("backoffDelayMs", () => {
  it("doubles from 5 s and caps at 60 s (top of the jitter range)", () => {
    const top = () => 1;
    assert.deepEqual(
      [1, 2, 3, 4, 5, 6, 20].map((n) => backoffDelayMs(n, null, top)),
      [5_000, 10_000, 20_000, 40_000, 60_000, 60_000, 60_000],
    );
  });

  it("is jittered over the upper half of the step", () => {
    assert.equal(backoffDelayMs(3, null, () => 0), 10_000);
    assert.equal(backoffDelayMs(3, null, () => 1), 20_000);
  });

  it("honours a larger Retry-After, never a smaller one, and caps it", () => {
    assert.equal(backoffDelayMs(1, 30, () => 1), 30_000);
    assert.equal(backoffDelayMs(5, 2, () => 1), 60_000);
    assert.equal(backoffDelayMs(1, 9_999, () => 1), 120_000);
  });
});

describe("classifyFailure", () => {
  it("stops on 401, 403 and 404", () => {
    assert.equal(classifyFailure(401, "NOT_AUTHENTICATED"), "stop");
    assert.equal(classifyFailure(null, "NOT_AUTHENTICATED"), "stop");
    assert.equal(classifyFailure(403, "FORBIDDEN"), "stop");
    assert.equal(classifyFailure(404, "NOT_FOUND"), "stop");
  });

  it("drops other 4xx", () => {
    assert.equal(classifyFailure(422, "VALIDATION"), "drop");
    assert.equal(classifyFailure(409, "LESSON_LOCKED"), "drop");
  });

  it("retries the network, timeouts, 408, 429, 5xx and 503", () => {
    for (const status of [null, 408, 429, 500, 502, 503, 504]) {
      assert.equal(classifyFailure(status, "SERVER"), "retry", String(status));
    }
  });
});

describe("unsent progress on the device", () => {
  const key = progressStorageKey(7, 42);

  it("is per user and per lesson", () => {
    assert.notEqual(progressStorageKey(7, 42), progressStorageKey(8, 42));
    assert.notEqual(progressStorageKey(7, 42), progressStorageKey(7, 43));
  });

  it("round-trips, and nothing left clears it", () => {
    const store = memory();
    saveUnsent(store, key, [[0, 10], [20, 30]], 30);
    assert.deepEqual(loadUnsent(store, key), [[0, 10], [20, 30]]);
    saveUnsent(store, key, [], 30);
    assert.equal(store.map.size, 0);
    assert.deepEqual(loadUnsent(store, key), []);
  });

  it("ignores garbage and missing storage", () => {
    const store = memory();
    store.setItem(key, "{nope");
    assert.deepEqual(loadUnsent(store, key), []);
    store.setItem(key, JSON.stringify({ segments: [[1, 2], "x", [3]] }));
    assert.deepEqual(loadUnsent(store, key), [[1, 2]]);
    assert.deepEqual(loadUnsent(null, key), []);
    saveUnsent(null, key, [[0, 1]], 1);
  });

  it("merges back into the tracker so the first report carries it", () => {
    const tracker = new WatchTracker();
    tracker.restore([[0, 10]]);
    tracker.play(10);
    tracker.advance(12);
    assert.deepEqual(tracker.snapshot(), [[0, 12]]);
    assert.deepEqual(tracker.flush(), [[0, 12]]);
  });
});
