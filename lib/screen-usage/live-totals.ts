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
 */

import type { UsageKind, UsageState, UsageSurface } from "./types";

/**
 * What the maths needs from a segment, saved (server) or not yet sent (this page).
 * `kind` and `state` also accept values this build does not know (a newer server).
 */
export interface CountedSegment {
  kind: UsageKind | (string & {});
  state: UsageState | (string & {});
  surface: UsageSurface;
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
};

/** A kind this build does not know belongs to no list: it is ignored, never counted. */
function listsOf(s: CountedSegment): ListKey[] {
  return Object.hasOwn(LISTS_OF, s.kind) ? LISTS_OF[s.kind as UsageKind](s) : NO_LISTS;
}

/**
 * @param window [from, to) in ms; segments are cut to it. Omit to count every segment whole.
 */
export function liveTotals(segments: CountedSegment[], window?: { from: number; to: number }): LiveTotals {
  const fromS = window ? toSec(window.from) : -Infinity;
  const toS = window ? toSec(window.to) : Infinity;

  const cut = segments
    .map((s) => {
      const start = toSec(Date.parse(s.started_at));
      const end = toSec(Date.parse(s.ended_at));
      const iv: Interval = [Math.max(start, fromS), Math.min(end, toS)];
      // Talking pro-rated to the part inside the window, as the report does.
      const talk = s.kind === "mic" && end > start ? s.talking_seconds * ((iv[1] - iv[0]) / (end - start)) : 0;
      return { iv, talk, lists: listsOf(s) };
    })
    .filter(({ iv }) => iv[1] > iv[0]);

  const pick = (key: ListKey) => merge(cut.filter(({ lists }) => lists.includes(key)).map(({ iv }) => [...iv] as Interval));
  const session = pick("session");
  const present = pick("visible");
  const covered = subtract(pick("covered"), present);
  // Several tiles sample the same camera; where they disagree a second-long edge, the surer verdict wins.
  const unverified = subtract(subtract(pick("unverified"), present), covered);
  const mic = pick("mic");
  const micOpen = total(mic);
  const talking = Math.round(Math.min(micOpen, cut.reduce((sum, { talk }) => sum + talk, 0)));
  const deadMic = total(pick("dead"));

  return {
    connected: total(session),
    present: total(present),
    noFace: total(subtract(subtract(subtract(pick("no_face"), present), covered), unverified)),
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
    presentTabHidden: total(intersect(present, pick("tab_hidden"))),
    virtualCam: total(pick("virtual")),
    staticFace: total(pick("static")),
  };
}
