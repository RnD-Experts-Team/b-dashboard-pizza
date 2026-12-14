/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The station's fact-based decisions (shared contract §5). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseKitFacts, isFresh, type KitFacts } from "./kit-facts";
import {
  MIN_AUDIBLE_LEVEL,
  NO_ZERO_PEAK,
  audioLevelBetween,
  createTalkTracker,
  createVideoTracker,
  decideAudio,
  decideDisplay,
  decideMic,
  isSpeaking,
  outputEndpoint,
  zeroPeakStep,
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

/** Feeds 100 ms samples: `pattern` is one char per sample, "#" voiced, "." not voiced. */
function talk(pattern: string): SegmentEvent[] {
  const tracker = createTalkTracker();
  const events = [...pattern].flatMap((ch, i) => tracker.sample(i * 100, ch === "#"));
  return [...events, ...tracker.end()];
}

/** The total talk time of a list of open/close events. */
function talkedMs(events: SegmentEvent[]): number {
  return events.reduce((sum, e) => sum + (e.type === "close" ? e.at : -e.at), 0);
}

describe("talk stretches (3 of the last 5 samples voiced)", () => {
  it("speech with a 100–200 ms dip every 300 ms is one segment", () => {
    // 3 s of speech: 300 ms voiced, then a 100 or 200 ms dip, over and over.
    const speech = "###.###..".repeat(4) + "###." + "###";
    const events = talk(speech + ".".repeat(25));
    assert.deepEqual(events, [
      { type: "open", at: 0 },
      { type: "close", at: (speech.length - 1) * 100 },
    ]);
  });

  it("a single voiced sample opens nothing", () => {
    assert.deepEqual(talk("...#......................"), []);
    assert.deepEqual(talk("#.........#.........#....."), []);
  });

  it("two voiced samples in five open nothing", () => {
    assert.deepEqual(talk("#..#......................."), []);
  });

  it("3 voiced samples out of 5 open, back-dated to the first voiced one", () => {
    const tracker = createTalkTracker();
    const pattern = "..#.#.#";
    const events = [...pattern].flatMap((ch, i) => tracker.sample(i * 100, ch === "#"));
    assert.deepEqual(events, [{ type: "open", at: 200 }]);
    assert.deepEqual(tracker.end(), [{ type: "close", at: 600 }]);
  });

  it("a 1 s reply is counted at about 1 s", () => {
    // 10 samples of speech with one dip inside: first to last voiced sample, 0.9 s. The received
    // audio's fading tail keeps the last samples voiced a little longer than the speech, so a
    // real 1 s reply measures about 1 s (end-to-end test).
    const events = talk("....####.#####" + ".".repeat(25));
    assert.deepEqual(events, [
      { type: "open", at: 400 },
      { type: "close", at: 1_300 },
    ]);
    assert.equal(talkedMs(events), 900);
  });

  it("closes 1.5 s after the last voiced sample, at that sample", () => {
    const tracker = createTalkTracker();
    [0, 100, 200].forEach((at) => tracker.sample(at, true));
    assert.equal(tracker.isOpen(), true);
    assert.deepEqual(tracker.sample(1_600, false), []);
    assert.deepEqual(tracker.sample(1_700, false), [{ type: "close", at: 200 }]);
    assert.equal(tracker.isOpen(), false);
  });

  it("speech 1.5 s or more after the last voiced sample is a new segment", () => {
    const p = "###" + ".".repeat(15) + "###" + ".".repeat(20);
    assert.deepEqual(talk(p), [
      { type: "open", at: 0 },
      { type: "close", at: 200 },
      { type: "open", at: 1_800 },
      { type: "close", at: 2_000 },
    ]);
  });

  it("a gap under 1.5 s does not end the segment", () => {
    // Last voiced at 200, the next at 1600: 1.4 s apart.
    const p = "###" + ".".repeat(13) + "#" + ".".repeat(20);
    assert.deepEqual(talk(p), [
      { type: "open", at: 0 },
      { type: "close", at: 1_600 },
    ]);
  });

  it("samples far apart (a throttled page) do not add up to an opening", () => {
    const tracker = createTalkTracker();
    const events = [0, 1_000, 2_000].flatMap((at) => tracker.sample(at, true));
    assert.deepEqual(events, []);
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

  it("polls more than 2.5 s apart (a sleep): closes at the last growth before it; the first poll after is a baseline", () => {
    const tracker = createVideoTracker();
    tracker.sample(0, 10);
    assert.deepEqual(tracker.sample(1_000, 40), [{ type: "open", at: 1_000 }]);
    // Asleep from 1 s to 60 s; the first poll after the wake shows growth (across the gap).
    assert.deepEqual(tracker.sample(60_000, 900), [{ type: "close", at: 1_000 }]);
    assert.equal(tracker.isOpen(), false);
    assert.deepEqual(tracker.sample(61_000, 930), [{ type: "open", at: 61_000 }]);
  });

  it("one skipped poll (2 s between readings) is not a gap", () => {
    const tracker = createVideoTracker();
    tracker.sample(0, 10);
    tracker.sample(1_000, 40);
    assert.deepEqual(tracker.sample(3_000, 100), []);
    assert.equal(tracker.isOpen(), true);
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

describe("received audio level (inbound-rtp)", () => {
  const counters = (energy: number, duration: number, samples: number) => ({
    totalAudioEnergy: energy,
    totalSamplesDuration: duration,
    totalSamplesReceived: samples,
  });

  it("level = sqrt(Δ energy / Δ duration); fresh while samples grow", () => {
    // 0.1 s of audio at RMS 0.1: energy grows by 0.1² × 0.1 = 0.001.
    const r = audioLevelBetween(counters(1, 10, 480_000), counters(1.001, 10.1, 484_800));
    assert.ok(r.level !== null && Math.abs(r.level - 0.1) < 1e-9);
    assert.equal(r.fresh, true);
    assert.equal(isSpeaking(r), true);
  });

  it("quiet audio is fresh but not voiced", () => {
    const r = audioLevelBetween(counters(1, 10, 480_000), counters(1.0000025, 10.1, 484_800)); // RMS 0.005
    assert.equal(r.fresh, true);
    assert.equal(isSpeaking(r), false);
  });

  it("no new samples, or no first reading: unknown, never 0, never speaking", () => {
    const stalled = audioLevelBetween(counters(1, 10, 480_000), counters(1, 10, 480_000));
    assert.deepEqual(stalled, { level: null, fresh: false });
    assert.deepEqual(audioLevelBetween(null, counters(1, 10, 480_000)), { level: null, fresh: false });
    assert.equal(isSpeaking({ level: null, fresh: true }), false);
  });

  it("a counter that went back (new track) is unknown", () => {
    assert.equal(audioLevelBetween(counters(5, 10, 480_000), counters(0.001, 0.1, 4_800)).level, null);
  });
});

describe("zero-peak tally (no_output)", () => {
  /** Readings every second: [talking, peak]. */
  const run = (readings: [boolean, number | null][]) =>
    readings.reduce((tally, [talking, peak], i) => zeroPeakStep(tally, 1_000 * i, talking, peak), NO_ZERO_PEAK);

  it("adds talking time with the meter at 0 across bursts; pauses reset nothing", () => {
    // 6 s of talk, a 5 s pause, 6 more s of talk, the meter at 0 all along.
    const tally = run([
      ...Array.from({ length: 6 }, (): [boolean, number] => [true, 0]),
      ...Array.from({ length: 5 }, (): [boolean, number] => [false, 0]),
      ...Array.from({ length: 6 }, (): [boolean, number] => [true, 0]),
    ]);
    assert.equal(tally.ms, 10_000);
    assert.equal(tally.firstAt, 0);
    const audio = decideAudio({
      playing: true,
      pageMuted: false,
      pageLevel: 1,
      facts: facts(),
      sinkLabel: null,
      zeroPeakWhileTalkMs: tally.ms,
    });
    assert.deepEqual(audio, { value: "silent", reason: "no_output" });
  });

  it("the meter above 0 while talking resets it; above 0 while not talking does not", () => {
    assert.deepEqual(run([[true, 0], [true, 0], [true, 0.2]]), NO_ZERO_PEAK);
    const kept = run([[true, 0], [true, 0], [false, 0.2], [true, 0], [true, 0]]);
    assert.equal(kept.ms, 2_000);
    assert.equal(kept.firstAt, 0);
  });

  it("unknown peak (no endpoint, no facts) changes nothing", () => {
    const tally = run([[true, 0], [true, 0], [true, null], [true, 0]]);
    assert.equal(tally.ms, 1_000);
  });
});
