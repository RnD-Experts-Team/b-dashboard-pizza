/**
 * The rows the live counter counts, built exactly as ScreensPizza will hold them: what the
 * server already has (`saved`), this page's own segments it has not sent yet, and the
 * stations' rows that came live over LiveKit (station-live.ts). Pure, so the parity test
 * (mirror.test.ts, against the server's own numbers in fixtures/live-parity.json) runs the
 * very code the page runs. Every time is on the server's clock.
 *
 *  - this page's rows: both ends to the nearest second plus the page's clock correction,
 *    talking capped at the stored length (ScreenUsageController::store);
 *  - the stations' rows: filed under this person as StationLinkController::witness() files
 *    them (file-rows.ts), under the same ids, each station's clock corrected as the server
 *    corrects it; the station's copy replaces the server's (it is the newer one);
 *  - a station sending facts today has today as a reporting day (ScreenUsageReport::reportingDays);
 *  - `liveUntil`: the latest moment every connected station has sent its rows for, less
 *    LIVE_MARGIN_MS. Time after it is not counted: a station's rows for it have not arrived,
 *    and a talk or video stretch still open there may yet close a little earlier.
 */

import type { CountedSegment } from "./live-totals";
import { workDayOf } from "./live-totals";
import type { MyUsageSegment, UsageSegmentReport } from "./types";
import { fileStationRows, roundedSeconds, stationSkewSeconds } from "@/lib/station-witness/file-rows";
import type { WitnessSegment } from "@/lib/station-witness/recorder";

const MS_PER_SECOND = 1_000;
/**
 * ScreenUsageController::SETTLED_MARGIN_SECONDS: a talk stretch closes up to 1.5 s after its
 * last voiced sample and video is judged over its last 2 s, so an open row may still end a
 * little before the moment it was sent at. The count stays this far behind.
 */
export const LIVE_MARGIN_MS = 5_000;
/** The longest row the server stores (a day). */
const MAX_ROW_SECONDS = 86_400;

/** One station's live rows on this page (station-live.ts StationLiveRoom, by room). */
export interface LiveStation {
  rows: WitnessSegment[];
  /** The station's clock at its latest send (ms). */
  at: number;
  /** This page's clock when it arrived (ms). */
  receivedAt: number;
  userId: string | null;
  /** Connected and sending recently: it holds the count back to its latest send. */
  holds: boolean;
  /** The station's clock correction this page settled on (s); measured from `at` when absent. */
  skewS?: number;
}

export interface MirrorInput {
  /** The server's rows for this person (GET /usage/mine), and its station id → room map. */
  saved: MyUsageSegment[];
  rooms: Record<string, string>;
  /** This page's segments: delivered and still in its journal. */
  own: UsageSegmentReport[];
  stations: Map<string, LiveStation>;
  /** The server's clock minus this page's (ms). */
  clock: number;
  /** Seconds the server adds to this page's timestamps. */
  rowSkew: number;
  /** Now, on the server's clock (ms). */
  now: number;
  reporting?: Record<string, [number, number][]>;
  /** room → days the station sends st_hear (ms). */
  hear?: Record<string, [number, number][]>;
}

export interface MirrorOutput {
  segments: CountedSegment[];
  reporting?: Record<string, [number, number][]>;
  hear?: Record<string, [number, number][]>;
  /** ms, server clock. */
  liveUntil: number;
}

/** A client timestamp as the server stores it: to the nearest second, plus its clock correction (s). */
export const storedIso = (iso: string, skewS: number) => new Date((roundedSeconds(iso) + skewS) * MS_PER_SECOND).toISOString();

export function mirrorRows(input: MirrorInput): MirrorOutput {
  const { clock, rowSkew, now } = input;
  const nowS = Math.floor(now / MS_PER_SECOND);
  // Server rows name their station by id; this page's own rows by room.
  const byId = new Map<string, CountedSegment>(
    input.saved.map((s) => [
      s.id.toLowerCase(),
      { ...s, room: s.station_id === null || s.station_id === undefined ? null : (input.rooms[String(s.station_id)] ?? null) },
    ]),
  );
  input.own.forEach((s) => {
    const startedAt = storedIso(s.started_at, rowSkew);
    const endedAt = storedIso(s.ended_at, rowSkew);
    const seconds = (Date.parse(endedAt) - Date.parse(startedAt)) / MS_PER_SECOND;
    // The server drops a row that ends before it starts or runs over a day.
    if (seconds < 0 || seconds > MAX_ROW_SECONDS) return;
    byId.set(s.id.toLowerCase(), { ...s, started_at: startedAt, ended_at: endedAt, talking_seconds: Math.min(Math.trunc(s.talking_seconds), seconds) });
  });

  const reporting = input.reporting ? { ...input.reporting } : undefined;
  const hear = input.hear ? { ...input.hear } : undefined;
  /** Today as one of the station's days in `days`, if it is not there yet. */
  const addToday = (days: Record<string, [number, number][]>, room: string) => {
    const [a, b] = workDayOf(nowS).map((sec) => sec * MS_PER_SECOND);
    const known = days[room] ?? [];
    if (!known.some(([x, y]) => x <= a && y >= b)) days[room] = [...known, [a, b]];
  };
  let liveUntil = now;
  input.stations.forEach((station, room) => {
    if (!station.userId) return;
    const skewS = station.skewS ?? stationSkewSeconds(station.at, station.receivedAt + clock);
    const earlier = [...byId.entries()]
      .filter(([, s]) => s.kind === "st_online" && s.room === room)
      .map(([id, s]) => ({ id, from: Date.parse(s.started_at) / MS_PER_SECOND, to: Date.parse(s.ended_at) / MS_PER_SECOND }));
    // The station's copy is the newest: an open row it has since closed ends where it closed, which
    // can be before the end the server got while it was open (a talk stretch ends at its last voice).
    fileStationRows(station.rows, station.userId, room, skewS, nowS, earlier).forEach(({ id, ...row }) => {
      byId.set(id, row);
    });
    if (reporting && station.rows.some((r) => (r.kind === "talk" || r.kind === "video") && r.state !== null)) addToday(reporting, room);
    // A station sending st_hear today makes today one of its hear days (ScreenUsageReport::hearDays).
    if (hear && station.rows.some((r) => r.kind === "hear" && r.state !== null)) addToday(hear, room);
    if (station.holds) liveUntil = Math.min(liveUntil, (roundedSeconds(new Date(station.at).toISOString()) + skewS) * MS_PER_SECOND);
  });
  return { segments: [...byId.values()], reporting, hear, liveUntil: liveUntil - LIVE_MARGIN_MS };
}

/** A shift, ms: from its first connected moment to its latest one. */
export interface Shift {
  start: number;
  end: number;
}

/**
 * The person's current shift from their connected time (`session` rows, ms), as
 * ScreenUsageReport::shiftsStartingOn / currentShift chain it: merged, a break of `gapMs` or
 * more starts a new shift, and so does reaching `maxMs` from the shift's start. The latest
 * shift that started by `now`, while it is still running (its end less than `gapMs` ago and
 * its start less than `maxMs` ago); null when there is none.
 */
export function currentShift(sessions: [number, number][], now: number, gapMs: number, maxMs: number): Shift | null {
  const merged = [...sessions]
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])
    .reduce<[number, number][]>((out, [a, b]) => {
      const last = out[out.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else out.push([a, b]);
      return out;
    }, []);
  const shifts: Shift[] = [];
  merged.forEach(([from, to]) => {
    let a = from;
    while (a < to) {
      const open = shifts[shifts.length - 1];
      const shift = !open || a - open.end >= gapMs || a >= open.start + maxMs ? { start: a, end: a } : open;
      if (shift !== open) shifts.push(shift);
      const cut = Math.min(to, shift.start + maxMs);
      shift.end = Math.max(shift.end, cut);
      a = cut;
    }
  });
  const current = shifts.filter((sh) => sh.start <= now).pop() ?? null;
  return current && now - current.end < gapMs && now < current.start + maxMs ? current : null;
}

/** This person's connected time (`session` rows of their own pages), ms. */
export const sessionsOf = (segments: CountedSegment[]): [number, number][] =>
  segments.filter((s) => s.kind === "session" && s.surface !== "station").map((s) => [Date.parse(s.started_at), Date.parse(s.ended_at)]);
