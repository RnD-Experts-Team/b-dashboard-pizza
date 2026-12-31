/**
 * One tick of the live counter (lib/hooks/use-my-screen-usage.ts), as a pure function so the
 * live end-to-end test runs the very code the page runs:
 *   rows    = what the server has + this page's unsent rows + the stations' live rows, as the
 *             server will hold them (mirror.ts);
 *   shift   = the report's, from those rows; nothing after its latest connected moment counts;
 *   numbers = the server's settled totals for [since, until) + this page's count of
 *             [until, liveUntil), liveUntil being ~7 s ago (every connected station's latest
 *             send, less the server's 5 s margin);
 *   parity  = the page's own count of [since, until) against the server's, once per `until`.
 * A connected station holds the count at its latest send, however old (a pause, never a step
 * back); one that reports facts today but has sent no live rows here holds it at the server's
 * settled moment. Times are ms; `now` values are the server's clock
 * unless named `page…`.
 */

import { liveTotals, workDayOf, type LiveTotals } from "./live-totals";
import { currentShift, mirrorRows, sessionsOf, type LiveStation } from "./mirror";
import { reasonsOf, type LostReasons } from "./not-counting";
import type { StationLiveRoom } from "./station-live";
import type { ProbeDiagnostics } from "./recorder";
import type { MyUsageSegment, SettledUsage, UsageSegmentReport } from "./types";
import { stationSkewSeconds } from "@/lib/station-witness/file-rows";

const MS_PER_SECOND = 1_000;
/** A station's clock correction is re-measured on every send; it changes only by this much or more (s). */
const SKEW_JITTER_S = 2;
/** Two-way verification (before the fact rules only) judges no time newer than this. */
const PROVISIONAL_MS = 150_000;
/** The report's shift rules, until ScreensPizza says otherwise (ScreenUsageReport::SHIFT_GAP / SHIFT_MAX). */
const MS_PER_HOUR = 3_600_000;
const SHIFT_GAP_HOURS = 4;
const SHIFT_MAX_HOURS = 16;
const DEFAULT_SHIFT_GAP_MS = SHIFT_GAP_HOURS * MS_PER_HOUR;
const DEFAULT_SHIFT_MAX_MS = SHIFT_MAX_HOURS * MS_PER_HOUR;

/** What the server answered (GET /usage/mine), as the hook keeps it. */
export interface Saved {
  segments: MyUsageSegment[];
  /** The server's clock minus this browser's (ms), as measured. */
  clock: number;
  /** Seconds the server adds to this page's timestamps: 0 unless its clock is off by more than a minute. */
  rowSkew: number;
  verifyFrom: number | null;
  factsFrom: number | null;
  /** The strict rules from here on (ms); null: never. */
  strictFrom?: number | null;
  /** room → [first st_hear of the day, day end) ms, when the server sends them. */
  hear?: Record<string, [number, number][]>;
  /** [first `speak` of the day, day end) ms for this person, when the server sends them. */
  speak?: [number, number][];
  /** room → reporting days (ms), when the server sends them. */
  reporting: Record<string, [number, number][]> | undefined;
  shiftGapMs: number;
  shiftMaxMs: number;
  rooms: Record<string, string>;
  /** undefined: an older ScreensPizza that does not send it; null: not on a shift. */
  settled: SettledUsage | null | undefined;
}

/** The counter's numbers, seconds. */
export interface CountedNumbers {
  connected: number;
  present: number;
  talking: number;
  /** true: this page's own count alone (the server sent no settled totals). */
  estimate: boolean;
  /** Counted up to here, ms on this browser's clock; null when not on a shift. */
  until: number | null;
  /** How far behind now that is, ms. */
  checkingMs: number;
}

export interface LiveCountInput {
  saved: Saved | null;
  /** This page's segments, delivered and still in its journal. */
  own: UsageSegmentReport[];
  probes: ProbeDiagnostics[];
  stations: Map<string, StationLiveRoom>;
  /** This browser's clock now (ms). */
  pageNow: number;
  /** room → the clock correction settled on so far (s); updated in place. */
  stationSkews: Map<string, number>;
  /** The settled moment the parity was last checked for (server ms). */
  lastParityUntil: number | null;
}

export interface LiveCountOutput {
  /** The page's count up to liveUntil: the breakdown. */
  totals: LiveTotals;
  counted: CountedNumbers;
  /** Why a face's time did not count so far (s), by reason (not-counting.ts). */
  reasons: LostReasons;
  /** Start of the shift, ms on the server's clock. */
  since: number;
  /** The server's clock minus this browser's. */
  clock: number;
  /** Set once per new settled moment: the page's count of it against the server's (diff null when equal). */
  parity: { until: number; diff: Record<string, [number, number]> | null } | null;
}

type Numbers = Pick<LiveTotals, "connected" | "present" | "talking">;

const numbersOf = ({ connected, present, talking }: Numbers): Numbers => ({ connected, present, talking });

/**
 * The counter's numbers: the server's settled totals up to `until` plus this page's count of what
 * follows up to `liveUntil` (`full` − `upToUntil`, both counted from the shift's start so the
 * rules see whole segments), or the page's count alone when nothing is settled.
 */
function countedOf(
  settled: SettledUsage | null | undefined,
  full: LiveTotals,
  upToUntil: LiveTotals | null,
  liveUntil: number,
  now: number,
  pageOffset: number,
): CountedNumbers {
  const shown = { until: liveUntil - pageOffset, checkingMs: Math.max(0, now - liveUntil) };
  if (settled === undefined) return { ...numbersOf(full), estimate: true, ...shown };
  if (settled === null || settled.since === null || !upToUntil || liveUntil <= settled.until) {
    return settled && settled.since !== null
      ? { ...numbersOf(settled.totals), estimate: false, until: settled.until - pageOffset, checkingMs: Math.max(0, now - settled.until) }
      : { ...numbersOf(full), estimate: false, ...shown };
  }
  const tail = (key: keyof Numbers) => Math.max(0, full[key] - upToUntil[key]);
  return {
    connected: settled.totals.connected + tail("connected"),
    present: settled.totals.present + tail("present"),
    talking: settled.totals.talking + tail("talking"),
    estimate: false,
    ...shown,
  };
}

/** The differences between the page's count of [since, until) and the server's, or null when equal. */
function parityOf(settled: SettledUsage, page: LiveTotals): Record<string, [number, number]> | null {
  const keys: (keyof Numbers)[] = ["connected", "present", "talking"];
  const diffs = keys.filter((k) => settled.totals[k] !== page[k]).map((k): [string, [number, number]] => [k, [settled.totals[k], page[k]]]);
  return diffs.length > 0 ? Object.fromEntries(diffs) : null;
}

export function liveCount(input: LiveCountInput): LiveCountOutput {
  const { saved, pageNow, stationSkews } = input;
  const clock = saved?.clock ?? 0;
  const now = pageNow + clock;
  // Every station whose tile is connected holds the count at its latest send, however long ago:
  // its rows up to then are here, after it they are not. A pause, never a step back.
  const connected = new Set(input.probes.filter((p) => p.connected).map((p) => p.room));
  const stations = new Map<string, LiveStation>(
    [...input.stations].map(([room, st]) => {
      // One correction per station, changed only when the measure moves by more than its jitter:
      // a row must not move a second back and forth from one send to the next.
      const measured = stationSkewSeconds(st.at, st.receivedAt + clock);
      const kept = stationSkews.get(room);
      const skewS = kept !== undefined && Math.abs(measured - kept) < SKEW_JITTER_S ? kept : measured;
      stationSkews.set(room, skewS);
      return [room, { ...st, skewS, holds: st.live || connected.has(room) }];
    }),
  );
  const { segments, reporting, hear, liveUntil: stationsUntil } = mirrorRows({
    saved: saved?.segments ?? [],
    rooms: saved?.rooms ?? {},
    own: input.own,
    stations,
    clock,
    rowSkew: saved?.rowSkew ?? 0,
    now,
    reporting: saved?.reporting,
    hear: saved?.hear,
  });
  const shift = currentShift(sessionsOf(segments), now, saved?.shiftGapMs ?? DEFAULT_SHIFT_GAP_MS, saved?.shiftMaxMs ?? DEFAULT_SHIFT_MAX_MS);
  const settled = saved?.settled;
  // A connected station that reports facts today but has sent no live rows on this page (an older
  // page) could still take time away: nothing past the server's settled moment is counted for it.
  const [dayStart, dayEnd] = workDayOf(Math.floor(now / MS_PER_SECOND)).map((sec) => sec * MS_PER_SECOND);
  const unheard = [...connected].some(
    (room) => !stations.has(room) && (reporting?.[room] ?? []).some(([a, b]) => a <= dayStart && b >= dayEnd),
  );
  const liveUntil = unheard ? Math.min(stationsUntil, settled?.until ?? 0) : stationsUntil;
  // The server's shift when it sends one, so the page counts the same time as the server.
  const since = settled?.since ?? shift?.start ?? now;
  const end = shift?.end ?? now;
  const rules = { from: saved?.factsFrom ?? null, reporting, strictFrom: saved?.strictFrom ?? null, hear, speak: saved?.speak };
  const verify = { from: saved?.verifyFrom ?? null, until: now - PROVISIONAL_MS };
  const all = liveTotals(segments, { from: since, to: Math.min(liveUntil, end) }, verify, rules);
  // A face that has not moved since `stillSince` may yet turn out still (the page flags it after
  // 3 minutes, back-dated): present counts only up to that moment until it moves, so the counter
  // never takes back time it showed. Talking and the rest are not held.
  const stillSince = input.probes
    .map((p) => (p.connected ? (p.camera?.stillSince ?? null) : null))
    .filter((at): at is number => at !== null)
    .reduce<number | null>((min, at) => (min === null ? at : Math.min(min, at)), null);
  const totals =
    stillSince === null || stillSince + clock >= Math.min(liveUntil, end)
      ? all
      : { ...all, present: liveTotals(segments, { from: since, to: Math.max(since, stillSince + clock) }, verify, rules).present };
  const upToUntil = settled && settled.since !== null ? liveTotals(segments, { from: since, to: Math.min(settled.until, end) }, verify, rules) : null;
  const parity =
    settled && upToUntil && input.lastParityUntil !== settled.until ? { until: settled.until, diff: parityOf(settled, upToUntil) } : null;
  return { totals, counted: countedOf(settled, totals, upToUntil, liveUntil, now, clock), reasons: reasonsOf(all, totals), since, clock, parity };
}
