/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * Station page auto-reload on a new build (shared contract §8). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BUILD_RELOAD_MAX_WAIT_MS, buildReloadDue, observeBuild, type BuildReloadState } from "./build-reload";

const START: BuildReloadState = { running: null, latest: null, newSince: 0 };

describe("build reload", () => {
  it("the first answer is the running build: no reload", () => {
    const s = observeBuild(START, "A", 1_000);
    assert.deepEqual(s, { running: "A", latest: "A", newSince: 0 });
    assert.equal(buildReloadDue(s, 0, 2_000), false);
  });

  it("ignores ids that say nothing about a deploy", () => {
    assert.deepEqual(observeBuild(START, "unknown", 1), START);
    assert.deepEqual(observeBuild(START, null, 1), START);
    const s = observeBuild(START, "A", 1);
    assert.deepEqual(observeBuild(s, "development", 2), s);
  });

  it("a new build reloads at once when no manager is connected", () => {
    const s = observeBuild(observeBuild(START, "A", 0), "B", 10_000);
    assert.equal(s.newSince, 10_000);
    assert.equal(buildReloadDue(s, 0, 10_000), true);
  });

  it("with a manager connected it waits, at most 60 minutes from when the build was first seen", () => {
    let s = observeBuild(observeBuild(START, "A", 0), "B", 10_000);
    s = observeBuild(s, "B", 20_000); // seen again: still counted from 10 000
    assert.equal(s.newSince, 10_000);
    assert.equal(buildReloadDue(s, 1, 10_000 + BUILD_RELOAD_MAX_WAIT_MS - 1), false);
    assert.equal(buildReloadDue(s, 2, 10_000 + BUILD_RELOAD_MAX_WAIT_MS), true);
  });

  it("a rollback to the running build cancels the reload", () => {
    const s = observeBuild(observeBuild(observeBuild(START, "A", 0), "B", 10_000), "A", 20_000);
    assert.equal(buildReloadDue(s, 0, 30_000), false);
  });
});
