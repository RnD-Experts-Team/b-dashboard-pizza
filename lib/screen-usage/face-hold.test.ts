/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The manager camera's face hold (shared contract §6). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FACE_HOLD_MS, faceHoldStep } from "./face-hold";

const FACE = 1_000_000;

describe("face hold", () => {
  it("stays visible for up to 60 s after the last face", () => {
    assert.deepEqual(faceHoldStep("visible", "no_face", FACE, FACE + 1_000), { kind: "hold" });
    assert.deepEqual(faceHoldStep("visible", "unverified", FACE, FACE + FACE_HOLD_MS - 1), { kind: "hold" });
  });

  it("is cut at the last face + 60 s when no face came back", () => {
    assert.deepEqual(faceHoldStep("visible", "no_face", FACE, FACE + FACE_HOLD_MS), { kind: "cut", at: FACE + FACE_HOLD_MS });
    // Sampled late (a throttled page): still cut at last face + 60 s, not at the late sample.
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
