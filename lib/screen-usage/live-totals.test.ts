/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The live "Today" chip under the fact-based rules: the same cases as ScreensPizza's
 * tests/Feature/FactBasedReportTest.php, so the chip and the report agree. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { liveTotals, workDayOf, type CountedSegment, type FactRules } from "./live-totals";

const T0 = Date.parse("2026-12-02T15:00:00Z");
const MIN = 60_000;
const STATION = "make-line-1001";
const OTHER = "boh-1001";
const FACTS_FROM = Date.parse("2026-12-01T00:00:00Z");
const VERIFY_FROM = Date.parse("2026-11-01T00:00:00Z");
const WINDOW = { from: Date.parse("2026-12-02T00:00:00Z"), to: Date.parse("2026-12-03T12:00:00Z") };
const VERIFY = { from: VERIFY_FROM, until: WINDOW.to };

const iso = (min: number) => new Date(T0 + min * MIN).toISOString();

function row(kind: string, state: string | null, fromMin: number, toMin: number, talking = 0, surface = "page", room = STATION): CountedSegment {
  return { kind, state, surface: surface as CountedSegment["surface"], room, started_at: iso(fromMin), ended_at: iso(toMin), talking_seconds: talking };
}
const saw = (kind: string, state: string | null, fromMin: number, toMin: number, room = STATION) => row(kind, state, fromMin, toMin, 0, "station", room);

/** Connected with the station in the main tile, a face and an open mic for the hour. */
const manager = (talking = 1200): CountedSegment[] => [
  row("session", null, 0, 60),
  row("main", null, 0, 60),
  row("camera", "visible", 0, 60),
  row("mic", "open", 0, 60, talking),
];

const count = (segments: CountedSegment[], facts: FactRules = { from: FACTS_FROM }, verify: { from: number | null; until: number } = VERIFY) =>
  liveTotals(segments, WINDOW, verify, facts);

describe("live totals, fact-based rules (FactBasedReportTest)", () => {
  it("talking is the voice the station heard minus its silent speaker", () => {
    const t = count([
      ...manager(),
      saw("st_online", null, 0, 60),
      saw("st_video", "receiving", 0, 60),
      saw("st_talk", "speaking", 0, 10),
      saw("st_talk", "speaking", 20, 30),
      saw("st_audio", "silent", 25, 30),
    ]);
    assert.equal(t.talking, 15 * 60);
    assert.equal(t.talkingUnheard, 5 * 60);
    assert.equal(t.talkingUnconfirmed, 0);
    assert.equal(t.present, 3600);
    assert.equal(t.presentBlocked, 0);
    assert.equal(t.presentUnconfirmed, 0);
  });

  it("where the station sent nothing the manager's own talking counts and nothing is taken", () => {
    const t = count(manager(1200));
    assert.equal(t.talking, 1200);
    assert.equal(t.present, 3600);
    assert.equal(t.presentUnconfirmed, 0);
    assert.equal(t.presentBlocked, 0);
    assert.equal(t.talkingUnconfirmed, 0);
    assert.equal(t.talkingUnheard, 0);
  });

  it("the manager's talking fills in only the time the station did not report", () => {
    const t = count([...manager(1200), saw("st_online", null, 0, 30), saw("st_video", "receiving", 0, 30), saw("st_talk", "speaking", 0, 5)]);
    assert.equal(t.talking, 300 + 600);
  });

  it("Talk to All heard at two stations counts once", () => {
    const t = count([
      row("session", null, 0, 60),
      row("session", null, 0, 60, 0, "page", OTHER),
      row("main", null, 0, 60),
      row("camera", "visible", 0, 60),
      row("talk_all", null, 0, 10, 0, "page", null as unknown as string),
      row("mic", "open", 0, 60, 600),
      row("mic", "open", 0, 60, 600, "page", OTHER),
      ...[STATION, OTHER].flatMap((room) => [
        saw("st_online", null, 0, 60, room),
        saw("st_video", "receiving", 0, 60, room),
        saw("st_talk", "speaking", 0, 10, room),
      ]),
    ]);
    assert.equal(t.talking, 600);
  });

  it("present loses only what the main tile station proved", () => {
    const t = count([
      ...manager(0),
      saw("st_online", null, 0, 60),
      saw("st_display", "hidden", 10, 20),
      saw("st_video", "receiving", 0, 40),
      saw("st_online", null, 0, 60, OTHER),
    ]);
    assert.equal(t.present, 30 * 60);
    assert.equal(t.presentBlocked, 30 * 60);
    assert.equal(t.presentUnconfirmed, 0);
    assert.equal(t.away, 30 * 60);
  });

  it("a station still on the old page takes nothing away", () => {
    const t = count([...manager(1200), saw("st_online", null, 0, 60)]);
    assert.equal(t.present, 3600);
    assert.equal(t.presentBlocked, 0);
    assert.equal(t.talking, 1200);
  });

  it("a station that reported facts that day (any manager, from the server) proves missing video", () => {
    const segments = [...manager(1200), saw("st_online", null, 0, 60)];
    const day = (at: string) => workDayOf(Math.floor(Date.parse(at) / 1000)).map((s) => s * 1000) as [number, number];
    // Another manager's video there the day before: not this day, still the old way.
    const dayBefore = count(segments, { from: FACTS_FROM, reporting: { [STATION]: [day("2026-12-01T18:00:00Z")] } });
    assert.equal(dayBefore.present, 3600);
    // Earlier the same day in the stores' clock: no video for this manager is a proven fault.
    const sameDay = count(segments, { from: FACTS_FROM, reporting: { [STATION]: [day("2026-12-02T13:00:00Z")] } });
    assert.equal(sameDay.present, 0);
    assert.equal(sameDay.presentBlocked, 3600);
    assert.equal(sameDay.talking, 0);
  });

  it("every consumer counts the same", () => {
    const t = count([
      ...manager(1200),
      saw("st_online", null, 0, 60),
      saw("st_video", "receiving", 0, 40),
      saw("st_talk", "speaking", 0, 10),
      saw("st_talk", "speaking", 45, 50),
      saw("st_audio", "silent", 45, 50),
    ]);
    assert.equal(t.present, 40 * 60);
    assert.equal(t.presentBlocked, 20 * 60);
    assert.equal(t.talking, 600);
    assert.equal(t.talkingUnheard, 300);
    assert.equal(t.presentUnconfirmed, 0);
  });

  it("time before facts_from keeps the old rules exactly", () => {
    const segments = [
      ...manager(1200),
      row("tab", "hidden", 30, 50),
      row("share", "link", 5, 15),
      saw("st_online", null, 10, 50),
      saw("st_display", "shown", 10, 30),
      saw("st_display", "hidden", 30, 50),
      saw("st_audio", "heard", 10, 20),
      saw("st_audio", "silent", 20, 50),
      saw("st_video", "receiving", 10, 20),
      saw("st_talk", "speaking", 10, 40),
      saw("st_mic", "off", 12, 18),
    ];
    const later = count(segments, { from: Date.parse("2026-12-05T00:00:00Z") });
    const never = count(segments, { from: null });
    const withoutRules = liveTotals(segments, WINDOW, VERIFY);
    assert.deepEqual(later, never);
    assert.deepEqual(never, withoutRules);
    assert.equal(never.presentUnconfirmed, 20 * 60);
    assert.ok(never.talkingUnheard > 0);
  });

  it("a day across the cut-over is split there", () => {
    const t = count(
      [
        ...manager(1200),
        saw("st_online", null, 0, 60),
        saw("st_video", "receiving", 0, 45),
        saw("st_audio", "heard", 0, 60),
        saw("st_talk", "speaking", 40, 45),
      ],
      { from: Date.parse("2026-12-02T15:30:00Z") },
      { from: null, until: WINDOW.to },
    );
    assert.equal(t.talking, 600 + 300);
    assert.equal(t.present, 45 * 60);
    assert.equal(t.presentBlocked, 15 * 60);
  });

  it("work days are in the stores' clock (America/New_York)", () => {
    const [start, end] = workDayOf(Date.parse("2026-12-02T13:00:00Z") / 1000);
    assert.equal(new Date(start * 1000).toISOString(), "2026-12-02T05:00:00.000Z");
    assert.equal(new Date(end * 1000).toISOString(), "2026-12-03T05:00:00.000Z");
    // Across the March DST change: a 23-hour day.
    const [s2, e2] = workDayOf(Date.parse("2027-03-14T12:00:00Z") / 1000);
    assert.equal(e2 - s2, 23 * 3600);
  });
});
