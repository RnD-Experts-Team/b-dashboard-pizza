import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { VideoQuality } from "@/types/courses.types";
import { higherKey, levelForConnection, lowerKey, nearestKey, startingKey } from "./video-quality";

const q = (...keys: VideoQuality["key"][]): VideoQuality[] =>
  keys.map((key) => ({ key, label: key, stream_url: `https://x/${key}` }));

describe("levelForConnection", () => {
  it("maps the connection to a level", () => {
    assert.equal(levelForConnection("slow-2g"), "low");
    assert.equal(levelForConnection("2g"), "low");
    assert.equal(levelForConnection("3g"), "medium");
    assert.equal(levelForConnection("4g"), "medium");
    assert.equal(levelForConnection(null), "medium");
    assert.equal(levelForConnection(undefined), "medium");
  });
});

describe("nearestKey", () => {
  it("keeps a level that exists", () => {
    assert.equal(nearestKey("medium", q("low", "medium", "high")), "medium");
  });
  it("falls back to the nearest, the lower of two equally near", () => {
    assert.equal(nearestKey("medium", q("low", "high")), "low");
    assert.equal(nearestKey("low", q("medium", "high")), "medium");
    assert.equal(nearestKey("high", q("low", "medium")), "medium");
    assert.equal(nearestKey("low", q("high")), "high");
  });
  it("has nothing when there are no levels", () => {
    assert.equal(nearestKey("high", []), null);
  });
});

describe("startingKey", () => {
  it("prefers the saved pick when available", () => {
    assert.equal(startingKey(q("low", "medium", "high"), "low", "4g"), "low");
  });
  it("ignores a saved pick that is not a level, and one that is gone", () => {
    assert.equal(startingKey(q("medium", "high"), "bogus", "2g"), "medium");
    assert.equal(startingKey(q("high"), "low", "4g"), "high");
  });
  it("picks by connection without a saved pick", () => {
    assert.equal(startingKey(q("low", "medium", "high"), null, "2g"), "low");
    assert.equal(startingKey(q("low", "medium", "high"), null, "3g"), "medium");
    assert.equal(startingKey(q("low", "medium", "high"), null, "4g"), "medium");
    assert.equal(startingKey(q("low", "medium", "high"), null, null), "medium");
    assert.equal(startingKey(q("high"), null, null), "high");
  });
});

describe("lowerKey", () => {
  it("steps down one available level", () => {
    assert.equal(lowerKey("high", q("low", "medium", "high")), "medium");
    assert.equal(lowerKey("medium", q("low", "medium", "high")), "low");
    assert.equal(lowerKey("high", q("low", "high")), "low");
  });
  it("stops at the lowest", () => {
    assert.equal(lowerKey("low", q("low", "high")), null);
    assert.equal(lowerKey("high", q("high")), null);
  });
});

describe("higherKey", () => {
  it("steps up one available level", () => {
    assert.equal(higherKey("low", q("low", "medium", "high")), "medium");
    assert.equal(higherKey("low", q("low", "high")), "high");
  });
  it("stops at the highest", () => {
    assert.equal(higherKey("high", q("low", "high")), null);
    assert.equal(higherKey("low", q("low")), null);
  });
});
