/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * Page health between the station page and the kit (kit 2026.12.16.1). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { UNKNOWN_KIT_PAGE, kitPageReport, kitPageSortOf, parseKitPage } from "./kit-page";

const NOW = new Date("2026-12-16T12:00:00.000Z");
const TWO_MANAGERS = 2;

describe("kit page report", () => {
  it("sends managers, time, in call and camera", () => {
    assert.deepEqual(kitPageReport(TWO_MANAGERS, true, true, NOW), {
      managers: TWO_MANAGERS,
      at: "2026-12-16T12:00:00.000Z",
      inCall: true,
      cameraLive: true,
    });
    assert.equal(kitPageReport(0, true, false, NOW).cameraLive, false);
  });

  it("says nothing about the camera out of the call", () => {
    assert.equal(kitPageReport(0, false, false, NOW).cameraLive, null);
    assert.equal(kitPageReport(0, null, true, NOW).cameraLive, null);
    assert.equal(kitPageReport(0, null, null, NOW).inCall, null);
  });
});

describe("kit page state", () => {
  const restart = { at: "2026-12-16T11:00:00Z", reason: "page health: page silent for 3 minutes" };

  it("reads the heartbeat's facts.page", () => {
    const facts = { kit: "2026.12.16.1", page: { state: "camera_off", since: "2026-12-16T11:54:00Z", inCall: true, lastRestart: restart } };
    assert.deepEqual(parseKitPage(facts), { state: "camera_off", since: "2026-12-16T11:54:00Z", lastRestart: restart });
    assert.deepEqual(parseKitPage({ page: { state: "silent", since: "2026-12-16T11:50:00Z", lastRestart: null } }), {
      state: "silent",
      since: "2026-12-16T11:50:00Z",
      lastRestart: null,
    });
  });

  it("is unknown for an older kit, no facts or anything unreadable", () => {
    assert.deepEqual(parseKitPage(null), UNKNOWN_KIT_PAGE);
    assert.deepEqual(parseKitPage({ kit: "2026.12.09.1", display: {} }), UNKNOWN_KIT_PAGE);
    assert.deepEqual(parseKitPage({ page: "bad" }), UNKNOWN_KIT_PAGE);
    assert.equal(parseKitPage({ page: { state: "exploded" } }).state, "unknown");
    assert.equal(parseKitPage({ page: { state: "silent", since: "not a date" } }).since, null);
  });

  it("has no since when OK, but keeps the last restart", () => {
    const page = parseKitPage({ page: { state: "ok", since: "2026-12-16T11:00:00Z", lastRestart: restart } });
    assert.equal(page.since, null);
    assert.deepEqual(page.lastRestart, restart);
  });

  it("sorts silent, not in call, camera off, unknown, OK; longer first within a state", () => {
    const of = (state: string, since: string | null = null) => kitPageSortOf(parseKitPage({ page: { state, since } }));
    const order = [
      of("silent", "2026-12-16T11:00:00Z"),
      of("silent", "2026-12-16T11:50:00Z"),
      of("not_in_call", "2026-12-16T11:00:00Z"),
      of("camera_off", "2026-12-16T11:00:00Z"),
      kitPageSortOf(UNKNOWN_KIT_PAGE),
      of("ok"),
    ];
    assert.deepEqual([...order].sort((a, b) => b - a), order);
  });
});
