/** Republishing a manager's camera that is not leaving their browser. Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CAMERA_HEAL_BACKOFF_MS,
  CAMERA_HEAL_COOLDOWN_MS,
  CAMERA_HEAL_TRIES,
  NO_CAMERA_HEAL,
  afterCameraHeal,
  afterCameraSending,
  cameraHealAllowed,
  type CameraHealState,
} from "./camera-heal";

const START = 1_000;

/** `count` republishes, each as soon as it is allowed; returns the state and the times they were made at. */
const heals = (count: number): { state: CameraHealState; at: number[] } =>
  Array.from({ length: count }, (_, i) => i).reduce<{ state: CameraHealState; at: number[] }>(
    ({ state, at }) => {
      const wait = state.lastAt === null ? 0 : state.tries >= CAMERA_HEAL_TRIES ? CAMERA_HEAL_BACKOFF_MS : CAMERA_HEAL_COOLDOWN_MS;
      const now = (state.lastAt ?? START) + wait;
      assert.equal(cameraHealAllowed(state, now), true);
      return { state: afterCameraHeal(state, now), at: [...at, now] };
    },
    { state: NO_CAMERA_HEAL, at: [] },
  );

describe("camera heal", () => {
  it("the first republish is allowed at once, the next after the cooldown", () => {
    assert.equal(cameraHealAllowed(NO_CAMERA_HEAL, START), true);
    const { state } = heals(1);
    assert.equal(cameraHealAllowed(state, START + CAMERA_HEAL_COOLDOWN_MS - 1), false);
    assert.equal(cameraHealAllowed(state, START + CAMERA_HEAL_COOLDOWN_MS), true);
  });

  it("after the tries that did not help, one per long wait", () => {
    const { state, at } = heals(CAMERA_HEAL_TRIES);
    const last = at[at.length - 1];
    assert.equal(cameraHealAllowed(state, last + CAMERA_HEAL_COOLDOWN_MS), false);
    assert.equal(cameraHealAllowed(state, last + CAMERA_HEAL_BACKOFF_MS - 1), false);
    assert.equal(cameraHealAllowed(state, last + CAMERA_HEAL_BACKOFF_MS), true);
  });

  it("packets leaving again start the count over, and the cooldown still holds", () => {
    const { state, at } = heals(CAMERA_HEAL_TRIES);
    const sending = afterCameraSending(state);
    const last = at[at.length - 1];
    assert.equal(sending.tries, 0);
    assert.equal(cameraHealAllowed(sending, last + CAMERA_HEAL_COOLDOWN_MS - 1), false);
    assert.equal(cameraHealAllowed(sending, last + CAMERA_HEAL_COOLDOWN_MS), true);
    assert.equal(afterCameraSending(NO_CAMERA_HEAL), NO_CAMERA_HEAL);
  });
});
