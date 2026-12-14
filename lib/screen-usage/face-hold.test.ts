/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The manager camera's face hold (shared contract §6). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CAMERA_FLIP_SAMPLES, CANT_TELL_GRACE_MS, FACE_HOLD_MS, faceHoldStep } from "./face-hold";

const FACE = 1_000_000;

describe("face hold", () => {
  it("stays visible for up to the hold (10 s) after the last face", () => {
    assert.deepEqual(faceHoldStep("visible", "no_face", FACE, FACE + 1_000), { kind: "hold" });
    assert.deepEqual(faceHoldStep("visible", "unverified", FACE, FACE + FACE_HOLD_MS - 1), { kind: "hold" });
  });

  it("is cut at the last face + 10 s when no face came back", () => {
    assert.deepEqual(faceHoldStep("visible", "no_face", FACE, FACE + FACE_HOLD_MS), { kind: "cut", at: FACE + FACE_HOLD_MS });
    // Sampled late (a throttled page): still cut at last face + 10 s, not at the late sample.
    assert.deepEqual(faceHoldStep("visible", "no_face", FACE, FACE + 5 * FACE_HOLD_MS), { kind: "cut", at: FACE + FACE_HOLD_MS });
  });

  it("covered is never held (it ends at once through the usual rule)", () => {
    assert.deepEqual(faceHoldStep("visible", "covered", FACE, FACE + 1_000), { kind: "normal" });
  });

  it("no hold without a detected face, or when not visible", () => {
    assert.deepEqual(faceHoldStep("visible", "no_face", null, FACE), { kind: "normal" });
    assert.deepEqual(faceHoldStep("no_face", "no_face", FACE, FACE + 1_000), { kind: "normal" });
    assert.deepEqual(faceHoldStep("visible", null, FACE, FACE + 1_000), { kind: "normal" });
    assert.deepEqual(faceHoldStep("visible", "visible", FACE, FACE + 1_000), { kind: "normal" });
  });
});

describe("present timings (product decision 2026-12-14)", () => {
  it("holds 10 s, and a camera that can't be read for the grace is cut at last face + 10 s", () => {
    assert.equal(FACE_HOLD_MS, 10_000);
    assert.equal(CANT_TELL_GRACE_MS, 10_000);
    assert.equal(CAMERA_FLIP_SAMPLES, 2);
    // Frozen frames right after the last face: the grace runs out after the hold, the cut is back-dated.
    const graceOver = FACE + 1_000 + CANT_TELL_GRACE_MS + 1;
    assert.deepEqual(faceHoldStep("visible", "unverified", FACE, graceOver), { kind: "cut", at: FACE + FACE_HOLD_MS });
  });
});
