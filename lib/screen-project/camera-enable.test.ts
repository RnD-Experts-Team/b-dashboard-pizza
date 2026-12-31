/** Turning a manager's camera on, with retries. Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CAMERA_ENABLE_WAITS_MS, enableCameraWithRetry } from "./camera-enable";

/** A room whose camera takes on try number `takesOn` (0 = never); `rejects` makes the failed tries throw. */
function fakeRoom(takesOn: number, rejects = false) {
  const log = { tries: 0, slept: [] as number[], on: false, cancelled: false };
  const deps = {
    enable: async () => {
      log.tries += 1;
      if (log.tries === takesOn) log.on = true;
      else if (rejects) throw new Error("NotReadableError");
    },
    published: () => log.on,
    sleep: async (ms: number) => {
      log.slept.push(ms);
    },
    cancelled: () => log.cancelled,
  };
  return { log, deps };
}

describe("enableCameraWithRetry", () => {
  it("a camera that takes at once is asked for once", async () => {
    const { log, deps } = fakeRoom(1);
    assert.equal(await enableCameraWithRetry(deps), 1);
    assert.equal(log.tries, 1);
    assert.deepEqual(log.slept, [CAMERA_ENABLE_WAITS_MS[0]]);
  });

  it("a first try that is rejected is followed by another (Store 17: it used to stop there)", async () => {
    const { log, deps } = fakeRoom(2, true);
    assert.equal(await enableCameraWithRetry(deps), 2);
    assert.equal(log.tries, 2);
    assert.deepEqual(log.slept, CAMERA_ENABLE_WAITS_MS.slice(0, 2));
  });

  it("a try that resolves without a published camera counts as failed", async () => {
    const { log, deps } = fakeRoom(3);
    assert.equal(await enableCameraWithRetry(deps), 3);
    assert.equal(log.tries, 3);
  });

  it("gives up after the last wait", async () => {
    const { log, deps } = fakeRoom(0, true);
    assert.equal(await enableCameraWithRetry(deps), null);
    assert.equal(log.tries, CAMERA_ENABLE_WAITS_MS.length);
    assert.deepEqual(log.slept, [...CAMERA_ENABLE_WAITS_MS]);
  });

  it("stops when the tile no longer wants the camera", async () => {
    const { log, deps } = fakeRoom(0, true);
    const stopping = { ...deps, sleep: async (ms: number) => { log.slept.push(ms); if (log.slept.length === 2) log.cancelled = true; } };
    assert.equal(await enableCameraWithRetry(stopping), null);
    assert.equal(log.tries, 1);
  });
});
