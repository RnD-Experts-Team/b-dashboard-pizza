/**
 * A station's witness rows as ScreensPizza files them under one manager:
 * StationLinkController::witness(), line for line, so the live counter
 * (lib/hooks/use-my-screen-usage.ts) counts the rows a station has not pushed yet exactly as
 * the server will store them. Pure, unit tested (file-rows.test.ts).
 *
 *  - both ends to the nearest second, plus the station's clock correction (only past 60 s);
 *  - a row is dropped when it ends before it starts, runs over a day, ends more than a
 *    minute ahead of the server or more than 7 days ago;
 *  - `manager` (state = a user id) becomes that manager's `st_online` row, same id;
 *  - `talk` / `video` (state = a user id) become `st_talk` speaking / `st_video` receiving;
 *  - display / audio / camera / mic in a known state are cut to each manager's connection,
 *    the connections being the station's `manager` rows and, for one already delivered, its
 *    saved `st_online` row (`earlier`);
 *  - `online` and unknown states are dropped.
 * Only the rows filed under `userId` are returned: the page counts its own person only.
 */

import type { CountedSegment } from "@/lib/screen-usage/live-totals";
import type { WitnessSegment } from "./recorder";
import { sha256Hex } from "./sha256";

const MS_PER_SECOND = 1_000;
const SECONDS_PER_DAY = 86_400;
const MAX_AGE_DAYS = 7;
const LATEST_AHEAD_S = 60;
/**
 * StationLinkController::MEASURED_SKEW_MIN_SECONDS: a station clock off by less is not corrected.
 * The station measures its own offset, so 5 s and not a minute: station PCs 30 to 50 s behind
 * (Store 17, 2026-12-31) put "video received" that far from the manager's face.
 */
const SKEW_MIN_S = 5;

/** ScreenUsageSegment::STATION_KINDS: the states each station kind is stored with. */
const STATION_STATES: Record<string, readonly string[]> = {
  st_display: ["shown", "hidden"],
  st_audio: ["heard", "silent"],
  st_camera: ["ok", "covered", "missing", "off"],
  st_mic: ["missing", "dead", "off"],
};
/** The state a per-manager measurement is stored with. */
const MEASURED_STATE: Record<string, string> = { st_talk: "speaking", st_video: "receiving", st_hear: "receiving" };

/**
 * A user id as the station writes it: digits only (PHP ctype_digit).
 * Matches "42". Rejects "", "4a" and "-1".
 * Tester: https://regex101.com/?regex=%5E%5Cd%2B%24
 */
const DIGITS = /^\d+$/;

/** The table's ids are 26 characters. */
const ID_LENGTH = 26;
const ids = new Map<string, string>();
/** The id the server gives a state row cut to one connection: the same pair always gives the same row. */
export function cutRowId(stateId: string, managerId: string): string {
  const key = `${stateId}|${managerId}`;
  let id = ids.get(key);
  if (id === undefined) {
    id = sha256Hex(key).slice(0, ID_LENGTH);
    ids.set(key, id);
  }
  return id;
}

/** A filed row: the counter's segment plus the id the server stores it under. */
export interface FiledRow extends CountedSegment {
  id: string;
}

/** A connection already on the server: this person's saved `st_online` row at this station (seconds). */
export interface EarlierConnection {
  id: string;
  from: number;
  to: number;
}

/** StationLinkController::seconds(): a client timestamp to whole seconds, rounded to the nearest. */
export const roundedSeconds = (iso: string) => Math.round(Date.parse(iso) / MS_PER_SECOND);

const isoOf = (sec: number) => new Date(sec * MS_PER_SECOND).toISOString();

/**
 * @param rows the station's rows, on its own clock
 * @param skewS seconds the server adds to the station's timestamps (0 unless its clock is off by more than 60 s)
 * @param nowS the server's clock, seconds
 */
export function fileStationRows(
  rows: WitnessSegment[],
  userId: string,
  room: string,
  skewS: number,
  nowS: number,
  earlier: EarlierConnection[] = [],
): FiledRow[] {
  const oldest = nowS - MAX_AGE_DAYS * SECONDS_PER_DAY;
  const latest = nowS + LATEST_AHEAD_S;
  const managers = new Map<string, [string, number, number]>();
  const measured: FiledRow[] = [];
  const states: [string, string, string, number, number][] = [];
  const row = (id: string, kind: string, state: string | null, a: number, b: number): FiledRow => ({
    id,
    kind,
    state: state as CountedSegment["state"],
    surface: "station",
    room,
    started_at: isoOf(a),
    ended_at: isoOf(b),
    talking_seconds: 0,
  });

  rows.forEach((segment) => {
    const a = roundedSeconds(segment.started_at) + skewS;
    const b = roundedSeconds(segment.ended_at) + skewS;
    if (b < a || b - a > SECONDS_PER_DAY || b > latest || b < oldest) return;
    const id = segment.id.toLowerCase();
    const state = segment.state ?? null;
    const kind = `st_${segment.kind}`;
    if (segment.kind === "manager") {
      if (state !== null && DIGITS.test(state)) managers.set(id, [state, a, b]);
    } else if (segment.kind === "talk" || segment.kind === "video" || segment.kind === "hear") {
      if (state !== null && DIGITS.test(state) && state === userId) measured.push(row(id, kind, MEASURED_STATE[kind], a, b));
    } else if (kind !== "st_online" && state !== null && (STATION_STATES[kind] ?? []).includes(state)) {
      states.push([id, kind, state, a, b]);
    }
  });

  // Connections already delivered: the station's journal no longer has them, the server does.
  if (states.length > 0) {
    earlier.forEach(({ id, from, to }) => {
      if (!managers.has(id)) managers.set(id, [userId, from, to]);
    });
  }

  const filed = [...managers].flatMap(([managerId, [owner, from, to]]) => {
    if (owner !== userId) return [];
    const cut = states
      .filter(([, , , a, b]) => Math.min(b, to) > Math.max(a, from))
      .map(([stateId, kind, state, a, b]) => row(cutRowId(stateId, managerId), kind, state, Math.max(a, from), Math.min(b, to)));
    return [row(managerId, "st_online", null, from, to), ...cut];
  });
  return [...filed, ...measured];
}

/**
 * The seconds the server adds to a station's timestamps (StationLinkController::witness):
 * its clock's distance from the server's, only from 5 s up.
 * @param stationAt the station's clock when it sent (ms)
 * @param serverAt the server's clock at the same moment (ms)
 */
export function stationSkewSeconds(stationAt: number, serverAt: number): number {
  const skew = (serverAt - stationAt) / MS_PER_SECOND;
  return Math.abs(skew) >= SKEW_MIN_S ? Math.round(skew) : 0;
}
