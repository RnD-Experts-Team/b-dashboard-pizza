/**
 * "Won't count" notices on the manager's tiles (contract 2 §E). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { wontCountNotices, type StationReport, type WontCountInput } from "./wont-count";

const FINE: StationReport = { display: "shown", displayReason: null, audio: "heard", audioReason: null };

const notices = ({ report, ...rest }: Partial<Omit<WontCountInput, "report">> & { report?: Partial<StationReport> | null } = {}) =>
  wontCountNotices({
    userId: "42",
    camera: "visible",
    isMain: true,
    ...rest,
    report: report === null ? null : { ...FINE, ...report },
  });

describe("won't count notices", () => {
  it("nothing when all is well, or nothing is known", () => {
    assert.deepEqual(notices(), []);
    assert.deepEqual(notices({ report: null, camera: null }), []);
    assert.deepEqual(notices({ report: { audio: "unknown" } }), []);
    assert.deepEqual(notices({ camera: "unverified" }), []);
  });

  it("talking: muted, below 30 %, no speaker, nothing coming out", () => {
    const talk = (audioReason: StationReport["audioReason"]) => notices({ report: { audio: "silent", audioReason } });
    assert.deepEqual(talk("speaker_muted"), [{ kind: "talk", reason: "speaker_muted" }]);
    assert.deepEqual(talk("page_muted"), [{ kind: "talk", reason: "speaker_muted" }]);
    assert.deepEqual(talk("page_low"), [{ kind: "talk", reason: "speaker_low" }]);
    assert.deepEqual(talk("speaker_low"), [{ kind: "talk", reason: "speaker_low" }]);
    assert.deepEqual(talk("too_quiet"), [{ kind: "talk", reason: "speaker_low" }]);
    assert.deepEqual(talk("no_speaker"), [{ kind: "talk", reason: "no_speaker" }]);
    assert.deepEqual(talk("no_output"), [{ kind: "talk", reason: "no_output" }]);
  });

  it("silent without a reason is not a proven cause", () => {
    assert.deepEqual(notices({ report: { audio: "silent", audioReason: null } }), []);
  });

  it("present: the station's screen covered, off, not full screen", () => {
    const screen = (displayReason: StationReport["displayReason"]) => notices({ report: { display: "hidden", displayReason } });
    assert.deepEqual(screen("unfocused"), [{ kind: "present", reason: "screen_covered" }]);
    assert.deepEqual(screen("tab_hidden"), [{ kind: "present", reason: "screen_covered" }]);
    assert.deepEqual(screen("display_off"), [{ kind: "present", reason: "screen_off" }]);
    assert.deepEqual(screen("no_monitor"), [{ kind: "present", reason: "screen_off" }]);
    assert.deepEqual(screen("windowed"), [{ kind: "present", reason: "screen_windowed" }]);
  });

  it("present: the manager's own camera, on the main tile only", () => {
    assert.deepEqual(notices({ camera: "no_face" }), [{ kind: "present", reason: "no_face" }]);
    assert.deepEqual(notices({ camera: "covered" }), [{ kind: "present", reason: "camera_covered" }]);
    assert.deepEqual(notices({ camera: "off" }), [{ kind: "present", reason: "camera_off" }]);
    assert.deepEqual(notices({ camera: "no_face", isMain: false }), []);
  });

  it("video not reaching the station: only when the station says so for this manager", () => {
    assert.deepEqual(notices({ report: { video: { "42": false } } }), [{ kind: "present", reason: "video_not_reaching" }]);
    assert.deepEqual(notices({ report: { video: { "42": true, "7": false } } }), []);
    assert.deepEqual(notices({ report: { video: {} } }), []); // not watched long enough yet
    assert.deepEqual(notices({ report: {} }), []); // an older station page
    assert.deepEqual(notices({ report: { video: { "42": false } }, userId: null }), []);
    assert.deepEqual(notices({ report: { video: { "42": false } }, isMain: false }), []);
    // A camera that is off says so itself.
    assert.deepEqual(notices({ report: { video: { "42": false } }, camera: "off" }), [{ kind: "present", reason: "camera_off" }]);
  });

  it("station faults show on side tiles too", () => {
    const side = notices({ isMain: false, report: { display: "hidden", displayReason: "windowed", audio: "silent", audioReason: "speaker_muted" } });
    assert.deepEqual(side, [
      { kind: "present", reason: "screen_windowed" },
      { kind: "talk", reason: "speaker_muted" },
    ]);
  });
});
