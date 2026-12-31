/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The live counter against the report itself. fixtures/live-parity.json is written by
 * ScreensPizza's tests/Feature/LiveParityTest.php: whole shifts as the browsers send them
 * (this page's segments and two stations' journals, millisecond times, clocks off) and the
 * report's own numbers for them. The page's code (mirror.ts + live-totals.ts) must reach the
 * same numbers in every way the rows can reach it:
 *  - saved: everything already on the server (GET /usage/mine);
 *  - live: nothing on the server yet; this page's journal and the stations' rows over LiveKit;
 *  - mixed: the stations' first push on the server, the rest live, this page's rows unsent.
 * Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { liveTotals } from "./live-totals";
import { currentShift, mirrorRows, sessionsOf, type LiveStation } from "./mirror";
import type { MyUsageSegment, UsageSegmentReport } from "./types";
import type { WitnessSegment } from "@/lib/station-witness/recorder";

interface Mine {
  segments: MyUsageSegment[];
  rooms: Record<string, string>;
  reporting_days: Record<string, [number, number][]>;
  verify_from: number | null;
  facts_from: number | null;
  strict_from: number | null;
  hear_days: Record<string, [number, number][]>;
  speak_days: [number, number][];
}

interface Scenario {
  seed: number;
  now: string;
  page_sent_at: string;
  page: UsageSegmentReport[];
  stations: { room: string; first_sent_at: string; sent_at: string; first: WitnessSegment[]; rest: WitnessSegment[] }[];
  untils: string[];
  expected: {
    shift: { since: number; end: number };
    settled: Record<string, Record<string, number>>;
    mine_first: Mine;
    mine_final: Mine;
  };
}

const scenarios = JSON.parse(readFileSync(join(__dirname, "fixtures", "live-parity.json"), "utf8")) as Scenario[];
const PROVISIONAL_MS = 150_000;
const MS_PER_SECOND = 1_000;
const SHIFT_GAP_MS = 4 * 3_600_000;
const SHIFT_MAX_MS = 16 * 3_600_000;
/** StationLinkController::MEASURED_SKEW_MIN_SECONDS. */
const SKEW_MIN_MS = 5_000;

/** The server's reporting days by room, as the hook keeps them. */
const byRoom = (mine: Mine, byStation = mine.reporting_days): Record<string, [number, number][]> =>
  Object.fromEntries(Object.entries(byStation).flatMap(([id, days]) => (mine.rooms[id] ? [[mine.rooms[id], days]] : [])));

/** Seconds the server adds to the page's timestamps in this scenario. */
function rowSkewOf(s: Scenario): number {
  const skew = Date.parse(s.now) - Date.parse(s.page_sent_at);
  return Math.abs(skew) >= SKEW_MIN_MS ? Math.round(skew / MS_PER_SECOND) : 0;
}

/** The page's numbers for [since, until), from the rows as they reached it. */
function count(s: Scenario, until: number, input: { mine: Mine | null; own: boolean; stationRows: (st: Scenario["stations"][number]) => WitnessSegment[] }) {
  const now = Date.parse(s.now);
  const stations = new Map<string, LiveStation>(
    s.stations
      .map((st) => [st.room, { rows: input.stationRows(st), at: Date.parse(st.sent_at), receivedAt: now, userId: "42", holds: false }] as const)
      .filter(([, st]) => st.rows.length > 0),
  );
  const { segments, reporting, hear } = mirrorRows({
    saved: input.mine?.segments ?? [],
    rooms: input.mine?.rooms ?? {},
    own: input.own ? s.page : [],
    stations,
    clock: 0,
    rowSkew: rowSkewOf(s),
    now,
    reporting: input.mine ? byRoom(input.mine) : {},
    hear: input.mine ? byRoom(input.mine, input.mine.hear_days) : {},
  });
  // The shift as the page finds it from the same rows: the server's, and it ends where the server's ends.
  const shift = currentShift(sessionsOf(segments), now, SHIFT_GAP_MS, SHIFT_MAX_MS);
  assert.deepEqual(shift, { start: s.expected.shift.since, end: s.expected.shift.end });
  if (!shift) throw new Error("no shift");
  const facts = s.expected.mine_final.facts_from;
  const verifyFrom = s.expected.mine_final.verify_from;
  const t = liveTotals(segments, { from: shift.start, to: Math.min(until, shift.end) }, { from: verifyFrom, until: now - PROVISIONAL_MS }, { from: facts, reporting, strictFrom: s.expected.mine_final.strict_from, hear, speak: input.mine?.speak_days });
  return {
    connected: t.connected,
    present: t.present,
    talking: t.talking,
    present_blocked: t.presentBlocked,
    talking_unheard: t.talkingUnheard,
    present_controls_off: t.presentControlsOff,
  };
}

const MODES = {
  saved: (s: Scenario) => ({ mine: s.expected.mine_final, own: false, stationRows: () => [] }),
  live: () => ({ mine: null, own: true, stationRows: (st: Scenario["stations"][number]) => [...st.first, ...st.rest] }),
  mixed: (s: Scenario) => ({ mine: s.expected.mine_first, own: true, stationRows: (st: Scenario["stations"][number]) => st.rest }),
};

describe("the live counter counts exactly what the report counts", () => {
  scenarios.forEach((s) => {
    Object.entries(MODES).forEach(([mode, input]) => {
      it(`scenario ${s.seed}, rows ${mode}`, () => {
        s.untils.forEach((until) => {
          assert.deepEqual(count(s, Date.parse(until), input(s)), s.expected.settled[until], `until ${until}`);
        });
      });
    });
  });
});

/* ── The shift as it happens: rows arrive as they really do, the shown numbers never go down ── */

const STEP_MS = 41_000;
const SEND_EVERY_MS = 2_000;
/** From the station to this page. */
const LATENCY_MS = 150;
/** A station's talk stretch opens 0.4 s back-dated and closes 1.5 s after it really ended. */
const TALK_OPENS_LATE_MS = 400;
const CLOSES_LATE_MS = 1_500;

const isoAt = (ms: number) => new Date(ms).toISOString();

/** What the page knows at server time `t`: its own rows so far, and each station's rows at its latest send. */
function knownAt(s: Scenario, t: number) {
  const pageSkew = Date.parse(s.page_sent_at) - Date.parse(s.now);
  const tp = t + pageSkew;
  const own = s.page
    .filter((r) => Date.parse(r.started_at) <= tp)
    .map((r) => {
      const [a, b] = [Date.parse(r.started_at), Date.parse(r.ended_at)];
      const end = Math.min(b, tp);
      return { ...r, ended_at: isoAt(end), talking_seconds: b > a ? Math.round((r.talking_seconds * (end - a)) / (b - a)) : 0 };
    });
  const stations = new Map<string, LiveStation>(
    s.stations.map((st) => {
      const stationSkew = Date.parse(st.sent_at) - Date.parse(s.now);
      const sentServer = Math.floor((t - LATENCY_MS) / SEND_EVERY_MS) * SEND_EVERY_MS;
      const sentAt = sentServer + stationSkew;
      const rows = [...st.first, ...st.rest]
        // The first push's copy of a row is the same row, cut at the time: the full one stands for it.
        .filter((r, i, all) => all.findIndex((x) => x.id === r.id) === i)
        .map((r) => st.rest.find((x) => x.id === r.id) ?? r)
        .filter((r) => {
          const late = r.kind === "talk" ? TALK_OPENS_LATE_MS : 0;
          return Date.parse(r.started_at) + late <= sentAt;
        })
        .map((r) => {
          const b = Date.parse(r.ended_at);
          const closesLate = r.kind === "talk" || r.kind === "video" ? CLOSES_LATE_MS : 0;
          return b + closesLate > sentAt ? { ...r, ended_at: isoAt(Math.max(Date.parse(r.started_at), sentAt)) } : r;
        });
      return [st.room, { rows, at: sentAt, receivedAt: sentServer + LATENCY_MS, userId: "42", holds: true }] as const;
    }),
  );
  return { own, stations };
}

function shownAt(s: Scenario, t: number) {
  const { own, stations } = knownAt(s, t);
  const { segments, reporting, hear, liveUntil } = mirrorRows({ saved: [], rooms: {}, own, stations, clock: 0, rowSkew: rowSkewOf(s), now: t, reporting: {}, hear: {} });
  const shift = currentShift(sessionsOf(segments), t, SHIFT_GAP_MS, SHIFT_MAX_MS);
  if (!shift) return { present: 0, talking: 0 };
  const totals = liveTotals(segments, { from: shift.start, to: Math.min(liveUntil, shift.end) }, { from: null, until: t }, { from: s.expected.mine_final.facts_from, reporting, strictFrom: s.expected.mine_final.strict_from, hear });
  return { present: totals.present, talking: totals.talking };
}

describe("the live counter never goes down while the shift goes on", () => {
  scenarios.forEach((s) => {
    it(`scenario ${s.seed}`, () => {
      const start = s.expected.shift.since;
      const last = Date.parse(s.now);
      let prev = { present: 0, talking: 0 };
      for (let t = start; t <= last; t += STEP_MS) {
        const shown = shownAt(s, t);
        assert.ok(shown.present >= prev.present, `present went down at ${isoAt(t)}: ${prev.present} → ${shown.present}`);
        assert.ok(shown.talking >= prev.talking, `talking went down at ${isoAt(t)}: ${prev.talking} → ${shown.talking}`);
        prev = shown;
      }
      // And once everything has arrived it is the report's number for the shift.
      const final = s.expected.settled[s.untils[s.untils.length - 1]];
      assert.deepEqual(shownAt(s, last), { present: final.present, talking: final.talking });
    });
  });
});
