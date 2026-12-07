/**
 * Live totals: the same definitions and arithmetic ScreensPizza's report uses
 * (app/Services/ScreenUsageReport.php: build() + derive()), so the numbers on
 * screen are the numbers the report shows.
 *   - whole seconds: the server stores timestamps without milliseconds;
 *   - every segment is cut to the window, talking pro-rated to the part inside;
 *   - overlapping segments are merged before they are summed;
 *   - talking is capped at the time the mic was open.
 * Every value is in SECONDS.
 *
 * Present is ONLY camera state `visible`. An `unverified` camera, the anti-cheat
 * flag kinds (tab / device / liveness) and any kind or state this build does not
 * know never add to present or talking: unknown ones are ignored.
 *
 * What the stations reported (surface `station`) is checked as the report does
 * (ScreenUsageReport::derive / talkSplit): a face while the station's page was
 * hidden is blocked; talking while its speaker was proven silent is unheard; and
 * inside `verify` (two-way verification) a face or talking no station reported
 * this person connected for is unconfirmed. None of those count.
 */

import type { UsageKind, UsageState, UsageSurface, StationUsageKind } from "./types";

/**
 * What the maths needs from a segment, saved (server) or not yet sent (this page).
 * `kind` and `state` also accept values this build does not know (a newer server).
 */
export interface CountedSegment {
  kind: UsageKind | StationUsageKind | (string & {});
  state: UsageState | (string & {});
  surface: UsageSurface | "station";
  /** The station's LiveKit room; null / missing for talk_all. Ties talking and station reports together. */
  room?: string | null;
  started_at: string;
  ended_at: string;
  talking_seconds: number;
}

type Interval = [number, number];

const MS_PER_SECOND = 1000;

function merge(list: Interval[]): Interval[] {
  return list
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])
    .reduce<Interval[]>((out, [a, b]) => {
      const last = out[out.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else out.push([a, b]);
      return out;
    }, []);
}

/** `a` minus `b`; both merged and sorted. */
function subtract(a: Interval[], b: Interval[]): Interval[] {
  return a.flatMap(([start, end]) => {
    const { pieces, cursor } = b
      .filter(([bs, be]) => be > start && bs < end)
      .reduce<{ pieces: Interval[]; cursor: number }>(
        (acc, [bs, be]) => {
          if (bs > acc.cursor) acc.pieces.push([acc.cursor, bs]);
          return { pieces: acc.pieces, cursor: Math.max(acc.cursor, be) };
        },
        { pieces: [], cursor: start },
      );
    return cursor < end ? [...pieces, [cursor, end] as Interval] : pieces;
  });
}

/** The time in both `a` and `b`; both merged and sorted. */
const intersect = (a: Interval[], b: Interval[]): Interval[] => subtract(a, subtract(a, b));

const total = (ivs: Interval[]) => ivs.reduce((s, [a, b]) => s + (b - a), 0);
/** ms → whole seconds, as the server stores timestamps. */
const toSec = (ms: number) => Math.floor(ms / MS_PER_SECOND);

export interface LiveTotals {
  connected: number;
  present: number;
  noFace: number;
  covered: number;
  /** Camera on and uncovered, but the face check could not run. Not present. */
  unverified: number;
  cameraOff: number;
  away: number;
  micOpen: number;
  talking: number;
  silent: number;
  deadMic: number;
  micOff: number;
  talkAll: number;
  pip: number;
  /** A face while the station's page was hidden, or no station confirmed the person: not present. */
  presentBlocked: number;
  presentUnconfirmed: number;
  /** A face while every station showing it had its camera or mic switched off from the dashboard: not present. */
  presentControlsOff: number;
  /** Talking the station's speaker did not let through, or no station confirmed: not talking. */
  talkingUnheard: number;
  talkingUnconfirmed: number;
  /** Flags (docs/SCREEN-PROJECT.md §17): present while the tab was hidden, a virtual camera, a face that never moved. */
  presentTabHidden: number;
  virtualCam: number;
  staticFace: number;
}

type ListKey =
  | "session" | "pip" | "visible" | "no_face" | "covered" | "unverified" | "camera" | "mic" | "dead" | "talk_all"
  | "tab_hidden" | "virtual" | "static";

const CAMERA_STATES: readonly string[] = ["visible", "no_face", "covered", "unverified"];
const NO_LISTS: ListKey[] = [];

/** Which interval lists a segment belongs to (ScreenUsageReport::build's switch). */
const LISTS_OF: Record<UsageKind, (s: CountedSegment) => ListKey[]> = {
  session: (s) => (s.surface === "pip" ? ["session", "pip"] : ["session"]),
  main: () => NO_LISTS,
  // A camera state this build does not know still means "camera on", and nothing more.
  camera: (s) => (CAMERA_STATES.includes(s.state ?? "") ? ["camera", s.state as ListKey] : ["camera"]),
  mic: (s) => (s.state === "dead" ? ["mic", "dead"] : ["mic"]),
  talk_all: () => ["talk_all"],
  tab: (s) => (s.state === "hidden" ? ["tab_hidden"] : NO_LISTS),
  device: (s) => (s.state === "virtual" ? ["virtual"] : NO_LISTS),
  liveness: (s) => (s.state === "static" ? ["static"] : NO_LISTS),
  // Sharing time and the control log change no live figure.
  share: () => NO_LISTS,
  control: () => NO_LISTS,
};

/** A kind this build does not know belongs to no list: it is ignored, never counted. */
function listsOf(s: CountedSegment): ListKey[] {
  return Object.hasOwn(LISTS_OF, s.kind) ? LISTS_OF[s.kind as UsageKind](s) : NO_LISTS;
}

/** Station reports, by room: when it was connected to the person, and when its speaker was silent. */
interface StationLists {
  shown: Interval[];
  hidden: Interval[];
  online: Map<string, Interval[]>;
  silent: Map<string, Interval[]>;
  /** Some station showing the person had its camera or mic switched off from the dashboard. */
  off: Interval[];
  /** Some station showed the person with its camera and mic both on. */
  shownOk: Interval[];
}

const STATION_SURFACE = "station";

function stationLists(segments: { s: CountedSegment; iv: Interval }[]): StationLists {
  const byRoom = (kind: string, state: string | null) =>
    segments
      .filter(({ s }) => s.kind === kind && (state === null || s.state === state) && s.room)
      .reduce((map, { s, iv }) => map.set(s.room as string, [...(map.get(s.room as string) ?? []), iv]), new Map<string, Interval[]>());
  const all = (kind: string, state: string) =>
    merge(segments.filter(({ s }) => s.kind === kind && s.state === state).map(({ iv }) => [...iv] as Interval));
  const mergedEach = (map: Map<string, Interval[]>) => new Map([...map].map(([room, ivs]) => [room, merge(ivs)] as const));
  const offByRoom = mergedEach(
    new Map(
      [...new Set([...byRoom("st_camera", "off").keys(), ...byRoom("st_mic", "off").keys()])].map((room) => [
        room,
        [...(byRoom("st_camera", "off").get(room) ?? []), ...(byRoom("st_mic", "off").get(room) ?? [])],
      ]),
    ),
  );
  const shownByRoom = mergedEach(byRoom("st_display", "shown"));
  return {
    shown: all("st_display", "shown"),
    hidden: all("st_display", "hidden"),
    online: mergedEach(byRoom("st_online", null)),
    silent: mergedEach(byRoom("st_audio", "silent")),
    off: merge([...offByRoom.values()].flat().map((iv) => [...iv] as Interval)),
    shownOk: merge([...shownByRoom].flatMap(([room, shown]) => subtract(shown, offByRoom.get(room) ?? []))),
  };
}

/** How much of one mic span's talking is lost: [unheard seconds, unconfirmed seconds] of the span. */
function talkLost(iv: Interval, room: string | null | undefined, st: StationLists, judged: Interval[]): [number, number] {
  const span: Interval[] = [[...iv]];
  const online = room ? (st.online.get(room) ?? []) : [];
  const silent = room ? (st.silent.get(room) ?? []) : [];
  const unconfirmed = subtract(intersect(span, judged), online);
  return [total(subtract(intersect(span, silent), unconfirmed)), total(unconfirmed)];
}

/**
 * @param window [from, to) in ms; segments are cut to it. Omit to count every segment whole.
 * @param verify two-way verification over [from, until) in ms (from null: off). Time after
 *   `until` is not judged yet: the stations' reports for it have not arrived.
 */
export function liveTotals(
  segments: CountedSegment[],
  window?: { from: number; to: number },
  verify?: { from: number | null; until: number },
): LiveTotals {
  const fromS = window ? toSec(window.from) : -Infinity;
  const toS = window ? toSec(window.to) : Infinity;
  const judged: Interval[] =
    verify && verify.from !== null && verify.until > verify.from ? [[toSec(verify.from), toSec(verify.until)]] : [];

  const station = stationLists(
    segments
      .filter((s) => s.surface === STATION_SURFACE)
      .map((s) => ({ s, iv: [Math.max(toSec(Date.parse(s.started_at)), fromS), Math.min(toSec(Date.parse(s.ended_at)), toS)] as Interval }))
      .filter(({ iv }) => iv[1] > iv[0]),
  );

  const cut = segments
    .filter((s) => s.surface !== STATION_SURFACE)
    .map((s) => {
      const start = toSec(Date.parse(s.started_at));
      const end = toSec(Date.parse(s.ended_at));
      const iv: Interval = [Math.max(start, fromS), Math.min(end, toS)];
      // Talking pro-rated to the part inside the window, as the report does.
      const talk = s.kind === "mic" && end > start ? s.talking_seconds * ((iv[1] - iv[0]) / (end - start)) : 0;
      return { iv, talk, room: s.room, lists: listsOf(s) };
    })
    .filter(({ iv }) => iv[1] > iv[0]);

  const pick = (key: ListKey) => merge(cut.filter(({ lists }) => lists.includes(key)).map(({ iv }) => [...iv] as Interval));
  const session = pick("session");
  const face = pick("visible");
  // As ScreenUsageReport::derive: one station showing the person is enough (delivered).
  const delivered = intersect(face, station.shown);
  const blocked = subtract(intersect(face, station.hidden), delivered);
  const unconfirmed = intersect(subtract(subtract(face, station.shown), station.hidden), judged);
  // Every station showing the person had its camera or mic switched off from the dashboard.
  const controlsOff = subtract(intersect(delivered, station.off), station.shownOk);
  const present = subtract(subtract(subtract(face, blocked), unconfirmed), controlsOff);
  const covered = subtract(pick("covered"), face);
  // Several tiles sample the same camera; where they disagree a second-long edge, the surer verdict wins.
  const unverified = subtract(subtract(pick("unverified"), face), covered);
  const mic = pick("mic");
  const micOpen = total(mic);
  // Each span's talking, minus the share its station did not let through or did not confirm.
  const talk = cut
    .filter(({ talk: said }) => said > 0)
    .reduce(
      (acc, { iv, talk: said, room }) => {
        const len = iv[1] - iv[0];
        const [unheard, unconf] = talkLost(iv, room, station, judged);
        return {
          said: acc.said + said,
          unheard: acc.unheard + (said * unheard) / len,
          unconfirmed: acc.unconfirmed + (said * unconf) / len,
        };
      },
      { said: 0, unheard: 0, unconfirmed: 0 },
    );
  const talking = Math.round(Math.min(micOpen, Math.max(0, talk.said - talk.unheard - talk.unconfirmed)));
  const deadMic = total(pick("dead"));

  return {
    connected: total(session),
    present: total(present),
    noFace: total(subtract(subtract(subtract(pick("no_face"), face), covered), unverified)),
    covered: total(covered),
    unverified: total(unverified),
    cameraOff: total(subtract(session, pick("camera"))),
    away: total(subtract(session, present)),
    micOpen,
    talking,
    silent: Math.max(0, micOpen - talking - deadMic),
    deadMic,
    micOff: total(subtract(session, mic)),
    talkAll: total(pick("talk_all")),
    pip: total(pick("pip")),
    presentBlocked: total(blocked),
    presentUnconfirmed: total(unconfirmed),
    presentControlsOff: total(controlsOff),
    talkingUnheard: Math.round(talk.unheard),
    talkingUnconfirmed: Math.round(talk.unconfirmed),
    presentTabHidden: total(intersect(present, pick("tab_hidden"))),
    virtualCam: total(pick("virtual")),
    staticFace: total(pick("static")),
  };
}
