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
 *
 * From `facts.from` on (ScreensPizza livekit.facts_from, shared contract §7) the
 * fact-based rules apply instead, exactly as ScreenUsageReport::derive / proven /
 * factTalk: only a fault the station in the main tile PROVED takes present away
 * (its page hidden, or this person connected there with no video arriving, the
 * latter only on days that station reports facts); nothing is unconfirmed; talking
 * is the voice the stations heard arriving (st_talk minus st_audio silent), with the
 * person's own talking where a station did not report them, joined over stations
 * so Talk to All counts once. Time before `facts.from` keeps the rules above.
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
const SECONDS_PER_DAY = 86_400;
/** reportingDays() counts days in the stores' clock (ScreenUsageReport::WORK_DAY_TIMEZONE). */
const WORK_DAY_TIMEZONE = "America/New_York";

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
  | "tab_hidden" | "virtual" | "static" | "speak";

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
  // The manager's own speaking at one station (strict talking rule).
  speak: () => ["speak"],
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
  /** The fact rules' inputs, by room. */
  hiddenBy: Map<string, Interval[]>;
  heard: Map<string, Interval[]>;
  talk: Map<string, Interval[]>;
  video: Map<string, Interval[]>;
  /** st_hear: the manager's audio arriving at the station (strict talking rule). */
  hear: Map<string, Interval[]>;
  /** st_display shown or hidden: the station reported on the manager at all (strict present, older pages). */
  display: Map<string, Interval[]>;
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
    hiddenBy: mergedEach(byRoom("st_display", "hidden")),
    heard: mergedEach(byRoom("st_audio", "heard")),
    talk: mergedEach(byRoom("st_talk", null)),
    video: mergedEach(byRoom("st_video", null)),
    hear: mergedEach(byRoom("st_hear", null)),
    display: mergedEach(
      [...new Set([...byRoom("st_display", "shown").keys(), ...byRoom("st_display", "hidden").keys()])].reduce(
        (map, room) => map.set(room, [...(byRoom("st_display", "shown").get(room) ?? []), ...(byRoom("st_display", "hidden").get(room) ?? [])]),
        new Map<string, Interval[]>(),
      ),
    ),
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

/* ── Fact rules (from facts.from on): ScreenUsageReport::proven / factTalk / reportingDays ── */

/** The fact rules' cut-over and, when the server sends them, the days each station reported facts. */
export interface FactRules {
  /** ms; null: never (old rules everywhere). */
  from: number | null;
  /**
   * room → [start, end) ms of the days the station ran the fact-reporting page (ScreenUsageReport::
   * reportingDays, from ANY manager's st_talk / st_video). Without it, the days are read from this
   * person's own st_talk / st_video rows, which misses a day only another manager's rows prove.
   */
  reporting?: Record<string, [number, number][]>;
  /** ms; the strict rules from here on (ScreensPizza livekit.strict_from); null / missing: never. */
  strictFrom?: number | null;
  /** room → [first st_hear of the day, day end) ms (ScreenUsageReport::hearDays). */
  hear?: Record<string, [number, number][]>;
  /** [first `speak` of the day, day end) ms for this person (ScreenUsageReport::speakDays). */
  speak?: [number, number][];
}

/** Wall-clock parts of `sec` in the stores' clock, read back as if UTC (seconds). */
function zonedAsUtc(sec: number, parts: Intl.DateTimeFormat): number {
  const p = Object.fromEntries(parts.formatToParts(new Date(sec * MS_PER_SECOND)).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / MS_PER_SECOND;
}

let zoneFormat: Intl.DateTimeFormat | null = null;
function workDayFormat(): Intl.DateTimeFormat {
  zoneFormat ??= new Intl.DateTimeFormat("en-US", {
    timeZone: WORK_DAY_TIMEZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  return zoneFormat;
}

/** Midnight (seconds) of the given calendar date in the stores' clock. */
function zonedMidnight(y: number, m: number, d: number): number {
  const fmt = workDayFormat();
  const guess = Date.UTC(y, m - 1, d) / MS_PER_SECOND;
  const first = guess - (zonedAsUtc(guess, fmt) - guess);
  return guess - (zonedAsUtc(first, fmt) - first);
}

/** [start, end) seconds of the work day (stores' clock) holding `sec`. */
export function workDayOf(sec: number): Interval {
  const local = new Date(zonedAsUtc(sec, workDayFormat()) * MS_PER_SECOND);
  const [y, m, d] = [local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate()];
  return [zonedMidnight(y, m, d), zonedMidnight(y, m, d + 1)];
}

/** room → merged reporting days (seconds). */
function reportingDays(segments: CountedSegment[], rules: FactRules, factsFromS: number): Map<string, Interval[]> {
  if (rules.reporting) {
    return new Map(
      Object.entries(rules.reporting).map(([room, days]) => [room, merge(days.map(([a, b]) => [toSec(a), toSec(b)] as Interval))]),
    );
  }
  const days = segments
    .filter((s) => s.surface === STATION_SURFACE && (s.kind === "st_talk" || s.kind === "st_video") && s.room)
    .flatMap((s) => {
      const start = toSec(Date.parse(s.started_at));
      const end = toSec(Date.parse(s.ended_at));
      // A row is at most a day long, so its first and last days cover it (as the report).
      return end <= factsFromS - SECONDS_PER_DAY ? [] : [{ room: s.room as string, days: [workDayOf(start), workDayOf(Math.max(end - 1, 0))] }];
    });
  return days.reduce((map, { room, days: d }) => map.set(room, merge([...(map.get(room) ?? []), ...d])), new Map<string, Interval[]>());
}

/**
 * Rows ([start, end) seconds) as [first start of each work day, the day's end), merged
 * (ScreenUsageReport::fromFirstEvidence): a row running into the next day counts there from its start.
 */
function fromFirstEvidence(rows: Interval[]): Interval[] {
  const first = new Map<number, Interval>();
  rows.forEach(([a, b]) => {
    for (let t = a; t < Math.max(b, a + 1); ) {
      const [dayStart, dayEnd] = workDayOf(t);
      const kept = first.get(dayStart);
      first.set(dayStart, [Math.min(kept?.[0] ?? Infinity, t), dayEnd]);
      t = dayEnd;
    }
  });
  return merge([...first.values()]);
}

const rowSeconds = (s: CountedSegment): Interval => [toSec(Date.parse(s.started_at)), toSec(Date.parse(s.ended_at))];
const fromMs = (days: [number, number][]) => days.map(([a, b]) => [toSec(a), toSec(b)] as Interval);

/**
 * room → from the station's first st_hear of each work day to the day's end (ScreenUsageReport::
 * hearDays): the server's (any manager's rows) joined with this person's own newer rows.
 */
function hearDays(segments: CountedSegment[], rules: FactRules): Map<string, Interval[]> {
  const own = segments
    .filter((s) => s.surface === STATION_SURFACE && s.kind === "st_hear" && s.room)
    .reduce((map, s) => map.set(s.room as string, [...(map.get(s.room as string) ?? []), rowSeconds(s)]), new Map<string, Interval[]>());
  const rooms = new Set([...Object.keys(rules.hear ?? {}), ...own.keys()]);
  return new Map(
    [...rooms].map((room) => [room, merge([...fromMs(rules.hear?.[room] ?? []), ...fromFirstEvidence(own.get(room) ?? [])])] as const),
  );
}

/** The station in the main tile at each moment: the latest-started main tile still open (ScreenUsageReport::mainTiles). */
function mainTiles(tiles: { iv: Interval; room: string }[]): Map<string, Interval[]> {
  const sorted = [...tiles].sort((x, y) => x.iv[0] - y.iv[0]);
  const points = [...new Set(sorted.flatMap(({ iv }) => iv))].sort((x, y) => x - y);
  const out = new Map<string, Interval[]>();
  points.slice(0, -1).reduce<{ active: typeof sorted; next: number }>(
    (acc, p, k) => {
      const q = points[k + 1];
      let next = acc.next;
      const active = [...acc.active];
      while (next < sorted.length && sorted[next].iv[0] <= p) active.push(sorted[next++]);
      const open = active.filter(({ iv }) => iv[1] > p);
      if (open.length > 0) {
        const room = open[open.length - 1].room;
        out.set(room, [...(out.get(room) ?? []), [p, q]]);
      }
      return { active: open, next };
    },
    { active: [], next: 0 },
  );
  return new Map([...out].map(([room, ivs]) => [room, merge(ivs)] as const));
}

/** A [start, end, share of each second] piece of talking. */
type Piece = [number, number, number];

/** Overlapping pieces as non-overlapping ones holding the largest share at each moment (ScreenUsageReport::most). */
function most(pieces: Piece[]): Piece[] {
  const points = [...new Set(pieces.flatMap(([a, b]) => [a, b]))].sort((x, y) => x - y);
  return points.slice(0, -1).reduce<Piece[]>((out, p, k) => {
    const q = points[k + 1];
    const shares = pieces.filter(([a, b]) => a <= p && b > p).map(([, , share]) => share);
    if (shares.length === 0) return out;
    const share = Math.max(...shares);
    const last = out[out.length - 1];
    if (last && last[1] === p && last[2] === share) last[1] = q;
    else out.push([p, q, share]);
    return out;
  }, []);
}

const shareTotal = (pieces: Piece[]) => pieces.reduce((sum, [a, b, share]) => sum + (b - a) * share, 0);

/**
 * @param window [from, to) in ms; segments are cut to it. Omit to count every segment whole.
 * @param verify two-way verification over [from, until) in ms (from null: off). Time after
 *   `until` is not judged yet: the stations' reports for it have not arrived.
 * @param facts the fact rules' cut-over (omitted / from null: the old rules everywhere).
 */
export function liveTotals(
  segments: CountedSegment[],
  window?: { from: number; to: number },
  verify?: { from: number | null; until: number },
  facts?: FactRules,
): LiveTotals {
  const fromS = window ? toSec(window.from) : -Infinity;
  const toS = window ? toSec(window.to) : Infinity;
  const judged: Interval[] =
    verify && verify.from !== null && verify.until > verify.from ? [[toSec(verify.from), toSec(verify.until)]] : [];
  const factsFromS = facts && facts.from !== null ? toSec(facts.from) : null;
  // The time the fact rules apply to, and the time before it.
  const after: Interval[] = factsFromS === null ? [] : [[factsFromS, Infinity]];
  const before: Interval[] = factsFromS === null ? [[-Infinity, Infinity]] : [[-Infinity, factsFromS]];
  // The strict rules (ScreenUsageReport::strictFrom()): never before the fact rules.
  const strictFromS = factsFromS !== null && facts?.strictFrom != null ? Math.max(toSec(facts.strictFrom), factsFromS) : null;
  const strict: Interval[] = strictFromS === null ? [] : [[strictFromS, Infinity]];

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
      return { iv, talk, room: s.room, kind: s.kind, lists: listsOf(s) };
    })
    .filter(({ iv }) => iv[1] > iv[0]);

  // Fact rules: what each station reported, only on the days it reported facts (reportedOnline()).
  const reporting = factsFromS === null || !facts ? new Map<string, Interval[]>() : reportingDays(segments, facts, factsFromS);
  const reported = new Map(
    [...station.online].filter(([room]) => reporting.has(room)).map(([room, ivs]) => [room, intersect(ivs, reporting.get(room) ?? [])] as const),
  );

  const pick = (key: ListKey) => merge(cut.filter(({ lists }) => lists.includes(key)).map(({ iv }) => [...iv] as Interval));
  const session = pick("session");
  const face = pick("visible");
  // As ScreenUsageReport::derive: one station showing the person is enough (delivered).
  const delivered = intersect(face, station.shown);
  const blockedOld = subtract(intersect(face, station.hidden), delivered);
  const unconfirmedOld = intersect(subtract(subtract(face, station.shown), station.hidden), judged);
  // From facts.from on only a proven fault of the station in the main tile blocks (proven()),
  // and nothing is unconfirmed: a station that sent nothing takes nothing away.
  const mains = mainTiles(
    cut.filter(({ kind, room }) => kind === "main" && room).map(({ iv, room }) => ({ iv, room: room as string })),
  );
  const proven = merge(
    [...mains].flatMap(([room, main]) => {
      const noVideo = subtract(reported.get(room) ?? [], station.video.get(room) ?? []);
      const bad = merge([...(station.hiddenBy.get(room) ?? []), ...noVideo].map((iv) => [...iv] as Interval));
      return intersect(intersect(face, main), bad);
    }),
  );
  const blocked =
    factsFromS === null ? blockedOld : merge([...intersect(blockedOld, before), ...intersect(proven, after)].map((iv) => [...iv] as Interval));
  const unconfirmed = factsFromS === null ? unconfirmedOld : intersect(unconfirmedOld, before);
  // Every station showing the person had its camera or mic switched off from the dashboard.
  const controlsOff = subtract(intersect(delivered, station.off), station.shownOk);
  // Strict present (derive()): a face counts only while a station confirmed it, by video on a
  // fact-reporting day, else by its display report; a still face never counts.
  const confirmed = merge(
    [...new Set([...station.display.keys(), ...station.video.keys()])].flatMap((room) => {
      const rep = reporting.get(room) ?? [];
      return [...intersect(station.video.get(room) ?? [], rep), ...subtract(station.display.get(room) ?? [], rep)].map((iv) => [...iv] as Interval);
    }),
  );
  const strictUnconfirmed = strict.length === 0 ? [] : intersect(subtract(face, confirmed), strict);
  const unconfirmedAll = merge([...unconfirmed, ...strictUnconfirmed].map((iv) => [...iv] as Interval));
  const stillFace = strict.length === 0 ? [] : intersect(intersect(face, pick("static")), strict);
  const present = subtract(subtract(subtract(subtract(face, blocked), unconfirmedAll), controlsOff), stillFace);
  const covered = subtract(pick("covered"), face);
  // Several tiles sample the same camera; where they disagree a second-long edge, the surer verdict wins.
  const unverified = subtract(subtract(pick("unverified"), face), covered);
  const mic = pick("mic");
  const micOpen = total(mic);
  // Each mic span cut at facts.from, talking pro-rated (ScreenUsageReport::splitAtFacts).
  const spans = cut
    .filter(({ talk: said }) => said > 0)
    .flatMap(({ iv, talk: said, room }) => {
      if (factsFromS === null || iv[1] <= factsFromS) return [{ iv, talk: said, room, facts: false }];
      if (iv[0] >= factsFromS) return [{ iv, talk: said, room, facts: true }];
      const len = iv[1] - iv[0];
      return [
        { iv: [iv[0], factsFromS] as Interval, talk: (said * (factsFromS - iv[0])) / len, room, facts: false },
        { iv: [factsFromS, iv[1]] as Interval, talk: (said * (iv[1] - factsFromS)) / len, room, facts: true },
      ];
    });
  // Old rules: each span's talking, minus the share its station did not let through or did not confirm.
  const talk = spans
    .filter(({ facts: onFactSide }) => !onFactSide)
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
  // Strict talking (factTalk()): on the days this person's page sent `speak` rows, their own speaking
  // at each station while their audio arrived there (st_hear on its hear days, else st_online) and its
  // speaker was not proven silent. The fact rules below keep the rest of the time.
  const speakCut = cut.filter(({ kind, room }) => kind === "speak" && room);
  // From this person's first `speak` of each work day on (ScreenUsageReport::speakDays): the server's,
  // joined with every own row here (any shift: the window does not limit it).
  const speakDays = merge([
    ...fromMs(facts?.speak ?? []),
    ...fromFirstEvidence(segments.filter((s) => s.kind === "speak" && s.surface !== STATION_SURFACE).map(rowSeconds)),
  ]);
  const strictTalk = strict.length === 0 ? [] : intersect(strict, speakDays);
  const hearing = strict.length === 0 || !facts ? new Map<string, Interval[]>() : hearDays(segments, facts);
  const strictCountedParts: Interval[] = [];
  const strictLostParts: Interval[] = [];
  const spokeByRoom = speakCut.reduce(
    (map, { iv, room }) => map.set(room as string, [...(map.get(room as string) ?? []), [...iv] as Interval]),
    new Map<string, Interval[]>(),
  );
  [...spokeByRoom].forEach(([room, ivs]) => {
    const spoke = intersect(merge(ivs), strictTalk);
    const days = hearing.get(room) ?? [];
    const arrive = merge([...intersect(station.hear.get(room) ?? [], days), ...subtract(station.online.get(room) ?? [], days)].map((iv) => [...iv] as Interval));
    const silent = station.silent.get(room) ?? [];
    const reached = intersect(spoke, arrive);
    strictCountedParts.push(...subtract(reached, silent));
    strictLostParts.push(...intersect(reached, silent));
  });
  const strictCounted = merge(strictCountedParts.map((iv) => [...iv] as Interval));
  const factSide = subtract(after, strictTalk);
  // Fact rules (factTalk()): the voice each station heard arriving minus its silent speaker; the
  // person's own talking where a station did not report them; the most at each moment.
  const arrivedParts: Interval[] = [];
  const lostParts: Interval[] = [];
  [...station.talk].forEach(([room, ivs]) => {
    const heardHere = intersect(ivs, factSide);
    const silent = station.silent.get(room) ?? [];
    arrivedParts.push(...subtract(heardHere, silent));
    lostParts.push(...intersect(heardHere, silent));
  });
  const arrived = merge(arrivedParts.map((iv) => [...iv] as Interval));
  const factPieces: Piece[] = [
    ...arrived.map(([a, b]): Piece => [a, b, 1]),
    ...spans
      .filter(({ facts: onFactSide }) => onFactSide)
      .flatMap(({ iv: [a, b], talk: said, room }) => {
        const share = b > a ? Math.min(1, said / (b - a)) : 0;
        if (share <= 0) return [];
        const unreported = room ? subtract([[a, b]], reported.get(room) ?? []) : [[a, b] as Interval];
        return subtract(unreported, strictTalk).map(([x, y]): Piece => [x, y, share]);
      }),
    ...strictCounted.map(([a, b]): Piece => [a, b, 1]),
  ];
  const talkFacts = shareTotal(most(factPieces));
  const unheardFacts =
    total(subtract(merge(lostParts.map((iv) => [...iv] as Interval)), arrived)) +
    total(subtract(merge(strictLostParts.map((iv) => [...iv] as Interval)), strictCounted));
  const talkNet = Math.min(micOpen, Math.max(0, talk.said - talk.unheard - talk.unconfirmed));
  // The fact side is not capped at the mic time: a missing mic segment must not take away voice the station heard.
  const talking = Math.round(talkFacts > 0 ? talkNet + talkFacts : talkNet);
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
    presentUnconfirmed: total(unconfirmedAll),
    presentControlsOff: total(controlsOff),
    talkingUnheard: Math.round(talk.unheard + unheardFacts),
    talkingUnconfirmed: Math.round(talk.unconfirmed),
    presentTabHidden: total(intersect(present, pick("tab_hidden"))),
    virtualCam: total(pick("virtual")),
    staticFace: total(merge([...intersect(present, pick("static")), ...stillFace].map((iv) => [...iv] as Interval))),
  };
}
