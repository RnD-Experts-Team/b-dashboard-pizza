/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The station's fact-based decisions (shared contract §5). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseKitFacts, isFresh, type KitFacts } from "./kit-facts";
import {
  MIN_AUDIBLE_LEVEL,
  createTalkTracker,
  createVideoTracker,
  decideAudio,
  decideDisplay,
  decideMic,
  outputEndpoint,
  type AudioInputs,
  type SegmentEvent,
} from "./decisions";

const NOW = Date.parse("2026-12-09T14:00:00.000Z");

function facts(patch: Partial<KitFacts> = {}, display: Partial<KitFacts["display"]> = {}): KitFacts {
  const base = parseKitFacts({
    v: 1,
    kit: "2026.12.09.1",
    at: new Date(NOW).toISOString(),
    display: { front: true, fullscreen: true, monitors: 1, displayOn: true },
    speakers: [{ name: "Speakers (USB Audio)", default: true, muted: false, level: 100, peak: 0.21 }],
    mic: { name: "Microphone (USB Camera)", present: true, muted: false, peak: 0.03, zeroFor: 0 },
  });
  assert.ok(base);
  return { ...base, ...patch, display: { ...base.display, ...display } };
}

describe("kit facts", () => {
  it("parses the contract example and rejects junk", () => {
    const f = facts();
    assert.equal(f.kit, "2026.12.09.1");
    assert.equal(f.speakers[0].level, 100);
    assert.equal(parseKitFacts(null), null);
    assert.equal(parseKitFacts({ v: 1 }), null);
    assert.equal(parseKitFacts("x"), null);
  });

  it("is fresh under 5 s only", () => {
    const f = facts();
    assert.equal(isFresh(f, NOW, NOW + 4_999), true);
    assert.equal(isFresh(f, NOW, NOW + 5_000), false);
    assert.equal(isFresh(null, NOW, NOW), false);
    // Received just now, but the watchdog read it long ago: stale.
    assert.equal(isFresh({ ...f, at: new Date(NOW - 60_000).toISOString() }, NOW, NOW), false);
  });
});

describe("decideDisplay", () => {
  it("shown when the kit says front, full screen, a monitor, display not off", () => {
    assert.deepEqual(decideDisplay(facts(), "visible"), { value: "shown", reason: null });
    assert.deepEqual(decideDisplay(facts({}, { displayOn: null }), "visible"), { value: "shown", reason: null });
  });

  it("hidden on any proven kit fault, whatever the browser says", () => {
    assert.equal(decideDisplay(facts({}, { front: false }), "visible")?.reason, "unfocused");
    assert.equal(decideDisplay(facts({}, { fullscreen: false }), "visible")?.reason, "windowed");
    assert.equal(decideDisplay(facts({}, { monitors: 0 }), "visible")?.reason, "no_monitor");
    assert.equal(decideDisplay(facts({}, { displayOn: false }), "visible")?.reason, "display_off");
    assert.equal(decideDisplay(facts({}, { front: false }), "visible")?.value, "hidden");
  });

  it("the kit wins over the browser's visibility", () => {
    assert.deepEqual(decideDisplay(facts(), "hidden"), { value: "shown", reason: null });
  });

  it("without kit facts: hidden only when the page is hidden, else unknown", () => {
    assert.deepEqual(decideDisplay(null, "hidden"), { value: "hidden", reason: "tab_hidden" });
    assert.equal(decideDisplay(null, "visible"), null);
  });
});

describe("decideAudio (audible decision)", () => {
  const input = (patch: Partial<AudioInputs> = {}): AudioInputs => ({
    playing: true,
    pageMuted: false,
    pageLevel: 1,
    facts: facts(),
    sinkLabel: null,
    zeroPeakWhileTalkMs: 0,
    ...patch,
  });
  const reasonOf = (patch: Partial<AudioInputs>) => decideAudio(input(patch))?.reason;

  it("no row while no manager audio plays", () => {
    assert.equal(decideAudio(input({ playing: false, pageMuted: true })), null);
  });

  it("heard with fresh facts and nothing wrong", () => {
    assert.deepEqual(decideAudio(input()), { value: "heard", reason: null });
  });

  it("silent on the page's own mute or level, with or without the kit", () => {
    assert.equal(reasonOf({ pageMuted: true }), "page_muted");
    assert.equal(reasonOf({ pageLevel: 0.29 }), "page_low");
    assert.equal(reasonOf({ pageLevel: 0.29, facts: null }), "page_low");
    assert.equal(decideAudio(input({ pageLevel: MIN_AUDIBLE_LEVEL }))?.value, "heard");
  });

  it("unknown without kit facts when the page-side checks pass", () => {
    assert.equal(decideAudio(input({ facts: null })), null);
  });

  it("silent on a missing, muted or low endpoint", () => {
    assert.equal(reasonOf({ facts: facts({ speakers: [] }) }), "no_speaker");
    const muted = facts({ speakers: [{ name: "S", default: true, muted: true, level: 100, peak: 0 }] });
    assert.equal(reasonOf({ facts: muted }), "speaker_muted");
    const low = facts({ speakers: [{ name: "S", default: true, muted: false, level: 29, peak: 0.1 }] });
    assert.equal(reasonOf({ facts: low }), "speaker_low");
  });

  it("silent when page level × endpoint level is under 30 %", () => {
    const half = facts({ speakers: [{ name: "S", default: true, muted: false, level: 50, peak: 0.1 }] });
    assert.equal(reasonOf({ facts: half, pageLevel: 0.5 }), "too_quiet"); // 0.25
    assert.equal(decideAudio(input({ facts: half, pageLevel: 0.6 }))?.value, "heard"); // 0.30
  });

  it("silent when nothing came out for 10 s while speech arrived", () => {
    assert.equal(reasonOf({ zeroPeakWhileTalkMs: 10_000 }), "no_output");
    assert.equal(decideAudio(input({ zeroPeakWhileTalkMs: 9_999 }))?.value, "heard");
  });

  it("uses the endpoint the page chose, by name", () => {
    const two = facts({
      speakers: [
        { name: "Speakers (USB Audio)", default: true, muted: false, level: 100, peak: 0.2 },
        { name: "HDMI (Monitor)", default: false, muted: true, level: 100, peak: 0 },
      ],
    });
    assert.equal(reasonOf({ facts: two, sinkLabel: "HDMI (Monitor)" }), "speaker_muted");
    assert.equal(decideAudio(input({ facts: two, sinkLabel: "Default - Speakers (USB Audio)" }))?.value, "heard");
    assert.equal(reasonOf({ facts: two, sinkLabel: "Gone (Unplugged)" }), "no_speaker");
  });
});

describe("outputEndpoint", () => {
  it("falls back to the default endpoint without a choice", () => {
    const f = facts();
    assert.equal(outputEndpoint(f.speakers, null)?.name, "Speakers (USB Audio)");
    assert.equal(outputEndpoint([], null), null);
  });
});

describe("decideMic", () => {
  it("dead from 120 s of zero, back-dated", () => {
    assert.deepEqual(decideMic(facts({ mic: { name: "M", present: true, muted: false, peak: 0, zeroFor: 120 } }), null, NOW), {
      value: "dead",
      since: NOW - 120_000,
    });
    assert.equal(decideMic(facts({ mic: { name: "M", present: true, muted: false, peak: 0, zeroFor: 119 } }), null, NOW), null);
  });

  it("missing from the kit or the browser; the browser's wins", () => {
    assert.equal(decideMic(facts({ mic: { name: "", present: false, muted: false, peak: 0, zeroFor: 0 } }), null, NOW)?.value, "missing");
    assert.deepEqual(decideMic(null, NOW - 5_000, NOW), { value: "missing", since: NOW - 5_000 });
  });

  it("without kit facts only missing is known", () => {
    assert.equal(decideMic(null, null, NOW), null);
  });
});

/** Feeds 100 ms samples: `pattern` is one char per sample, "#" speaking, "." silent. */
function talk(pattern: string): SegmentEvent[] {
  const tracker = createTalkTracker();
  const events = [...pattern].flatMap((ch, i) => tracker.sample(i * 100, ch === "#"));
  return [...events, ...tracker.end()];
}

describe("talk bursts", () => {
  it("a burst under 300 ms does not count", () => {
    assert.deepEqual(talk("###....................."), []);
  });

  it("a 300 ms burst opens back-dated to its start and closes at its last speaking sample", () => {
    assert.deepEqual(talk("..####...................."), [
      { type: "open", at: 200 },
      { type: "close", at: 500 },
    ]);
  });

  it("closes only once the 1.5 s gap is over", () => {
    const tracker = createTalkTracker();
    [0, 100, 200, 300].forEach((at) => tracker.sample(at, true));
    assert.deepEqual(tracker.sample(1_700, false), []);
    assert.deepEqual(tracker.sample(1_800, false), [{ type: "close", at: 300 }]);
  });

  it("joins bursts less than 1.5 s apart", () => {
    // 0–300 speaking, gap, 1500–1800 speaking (starts 1.2 s after the first ended)
    const p = "####" + ".".repeat(11) + "####" + ".".repeat(20);
    assert.deepEqual(talk(p), [
      { type: "open", at: 0 },
      { type: "close", at: 1_800 },
    ]);
  });

  it("keeps bursts 1.5 s or more apart separate", () => {
    const p = "####" + ".".repeat(15) + "####" + ".".repeat(20);
    assert.deepEqual(talk(p), [
      { type: "open", at: 0 },
      { type: "close", at: 300 },
      { type: "open", at: 1_900 },
      { type: "close", at: 2_200 },
    ]);
  });

  it("a short blip in the gap neither joins nor extends", () => {
    const p = "####" + "......" + "##" + ".".repeat(20);
    assert.deepEqual(talk(p), [
      { type: "open", at: 0 },
      { type: "close", at: 300 },
    ]);
  });
});

describe("video arriving", () => {
  it("opens when frames grow and closes at the last growth once 2 s pass without", () => {
    const tracker = createVideoTracker();
    const seq: [number, number | null][] = [
      [0, 100],
      [1_000, 130],
      [2_000, 160],
      [3_000, 160],
      [4_000, 160],
      [5_000, 160],
    ];
    const events = seq.flatMap(([at, frames]) => tracker.sample(at, frames));
    assert.deepEqual(events, [
      { type: "open", at: 1_000 },
      { type: "close", at: 2_000 },
    ]);
  });

  it("no stats is no proof; end() closes at the last growth", () => {
    const tracker = createVideoTracker();
    tracker.sample(0, 10);
    tracker.sample(1_000, 40);
    tracker.sample(2_000, null);
    assert.equal(tracker.isOpen(), true);
    assert.deepEqual(tracker.end(), [{ type: "close", at: 1_000 }]);
  });
});
