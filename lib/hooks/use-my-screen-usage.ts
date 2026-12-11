"use client";

import { useEffect, useRef, useState } from "react";
import { screenUsageService } from "@/lib/api/services/screen-usage.service";
import { usageDebug, type ProbeDiagnostics, type RecorderSnapshot } from "@/lib/screen-usage/recorder";
import { liveTotals, workDayOf, type LiveTotals } from "@/lib/screen-usage/live-totals";
import { settledDrops, shownOf, type ShownSettled } from "@/lib/screen-usage/settled";
import { stationLive } from "@/lib/screen-usage/station-live";
import { currentShift, mirrorRows, sessionsOf } from "@/lib/screen-usage/mirror";
import { stationSkewSeconds } from "@/lib/station-witness/file-rows";
import type { MyUsageSegment, SettledUsage } from "@/lib/screen-usage/types";

/**
 * The signed-in person's Screen Project time in their CURRENT SHIFT, live to the second:
 *   saved  = their segments ScreensPizza already holds (every tab, every device), and
 *            what the stations reported while they were connected to them,
 *   +      = what this page recorded and has not sent yet (the recorder's journal),
 *   +      = what the stations recorded and have not sent yet (live, see below),
 * merged by segment id (the newer copy wins) and counted with the report's own rules
 * (mirror.ts, live-totals.ts; their parity with the report is tested on whole shifts,
 * mirror.test.ts).
 *
 * The shift is the report's (ScreenUsageReport::SHIFT_GAP / SHIFT_MAX): connected
 * time chained across breaks shorter than the gap, no longer than the maximum, and
 * nothing after its latest connected moment counts. It is what Boots on the Ground
 * counts on one work day, so the two show the same. A shift crosses midnight; a
 * calendar day would not match the report.
 *
 * The stations' side of the newest time comes live from the stations themselves (their
 * witness rows over LiveKit, lib/screen-usage/station-live.ts), filed under this person as
 * ScreensPizza files them (lib/station-witness/file-rows.ts), and every row, the page's
 * own included, is taken to whole seconds and corrected for clock skew exactly as the
 * server stores it. So this page counts the same rows with the same rules as the report,
 * up to `liveUntil`: the latest moment every connected station has sent its rows for
 * (about 7 s ago: their 2 s sends and the server's own 5 s margin). Nothing after it is
 * counted, so nothing counted is taken back when the stations' rows reach the server. A
 * connected station that reports facts but whose live rows do not arrive holds the count
 * at the server's settled moment instead.
 *
 * ScreensPizza stays the source of truth: the NUMBERS are its `settled` totals for
 * [since, until) (contract 2 §C) plus this page's count of [until, liveUntil). Where the
 * page counts [since, until) differently from the server, the difference is logged
 * (`[screen-usage] live count differs from the server`), and the server's number is the
 * one shown. An older ScreensPizza without `settled`: the live count alone, labelled as
 * an estimate.
 *
 * Read-only: nothing here is sent anywhere or fed back to the recorder, so the
 * view can't change what is recorded. The saved part is re-read after every
 * push of this page and every 30 s.
 */

const TICK_MS = 1_000;
const MS_PER_SECOND = 1_000;
/** The server only corrects a client clock that is off by more than this (ScreenUsageController::SKEW_MIN_SECONDS). */
const SKEW_MIN_MS = 60_000;
/** A connected station whose rows have not arrived for this long no longer holds the count back. */
const STATION_SILENT_MS = 15_000;
/** A station's clock correction is re-measured on every send; it changes only by this much or more (s). */
const SKEW_JITTER_S = 2;
const HALF = 2;
const FETCH_MARGIN_MS = 60 * 60_000;
/** The saved part (with the stations' reports and the settled totals) is re-read this often. */
const REFRESH_MS = 30_000;
/** Two-way verification (before the fact rules only) judges no time newer than this. */
const PROVISIONAL_MS = 150_000;
/** The report's shift rules, until ScreensPizza says otherwise (ScreenUsageReport::SHIFT_GAP / SHIFT_MAX). */
const DEFAULT_SHIFT_GAP_S = 4 * 3600;
const DEFAULT_SHIFT_MAX_S = 16 * 3600;
/** How far back the saved part is read: a whole shift plus the break before it. */
const LOOKBACK_MS = (DEFAULT_SHIFT_MAX_S + DEFAULT_SHIFT_GAP_S) * MS_PER_SECOND;

/** `unverified`: the camera is on and uncovered but the face check can't run — not counted as present. */
export type CameraNow = "visible" | "no_face" | "covered" | "unverified" | "off";
export type MicNow = "talking" | "open" | "dead" | "off";

export interface MyUsageNow {
  connected: boolean;
  camera: CameraNow;
  mic: MicNow;
}

/** The counter's numbers, seconds. */
export interface CountedNumbers {
  connected: number;
  present: number;
  talking: number;
  /** true: this page's own live count (the server sent no settled totals); false: the report's settled totals. */
  estimate: boolean;
  /** Settled up to here, ms on this browser's clock; null when estimated or not on a shift. */
  until: number | null;
  /** How much after `until` is still being checked, ms (0 when estimated). */
  checkingMs: number;
}

export interface MyUsageToday {
  /** The live count: the breakdown, a live estimate. */
  totals: LiveTotals;
  /** The numbers the counter shows: settled when the server sends them. */
  counted: CountedNumbers;
  now: MyUsageNow;
  /** When these numbers were counted, ms. */
  at: number;
  /** Start of the current shift, ms (now when not on a shift). */
  since: number;
  /** The saved part could not be read: totals cover this page's visit only. */
  savedFailed: boolean;
  lastPush: RecorderSnapshot["lastPush"];
  nextPushAt: number | null;
}

interface Saved {
  segments: MyUsageSegment[];
  /** The server's clock minus this browser's (ms), as measured. */
  clock: number;
  /** Seconds the server adds to this page's timestamps: 0 unless its clock is off by more than a minute. */
  rowSkew: number;
  verifyFrom: number | null;
  factsFrom: number | null;
  /** room → reporting days (ms), when the server sends them. */
  reporting: Record<string, [number, number][]> | undefined;
  shiftGapMs: number;
  shiftMaxMs: number;
  rooms: Record<string, string>;
  /** undefined: an older ScreensPizza that does not send it; null: not on a shift. */
  settled: SettledUsage | null | undefined;
}

/** The three numbers the counter shows. */
type Numbers = Pick<LiveTotals, "connected" | "present" | "talking">;

const numbersOf = ({ connected, present, talking }: Numbers): Numbers => ({ connected, present, talking });

/**
 * The counter's numbers (server clock, ms): the server's settled totals up to `until` plus this
 * page's count of what follows up to `liveUntil` (`full` − `upToUntil`, both counted from the
 * shift's start so the rules see whole segments), or the live count alone when there is nothing
 * settled. `pageOffset`: the server's clock minus this browser's, for the times shown.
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


const CAMERA_RANK: Exclude<CameraNow, "off">[] = ["visible", "no_face", "covered", "unverified"];

/** What the camera and mic are counted as at this moment, across this page's tiles. */
export function nowState(probes: ProbeDiagnostics[]): MyUsageNow {
  const live = probes.filter((p) => p.connected);
  const cams = live.filter((p) => p.camera?.on).map((p) => p.camera!.state);
  const mics = live.filter((p) => p.mic?.on);
  const camera = CAMERA_RANK.find((state) => cams.includes(state)) ?? "off";
  // First rule that holds wins: speaking, then an open mic with sound, then a dead one.
  const micRules: [MicNow, boolean][] = [
    ["talking", live.some((p) => p.speaking)],
    ["open", mics.some((p) => p.mic!.state === "open")],
    ["dead", mics.length > 0],
  ];
  const mic = micRules.find(([, holds]) => holds)?.[0] ?? "off";
  return { connected: live.length > 0, camera, mic };
}

export function useMyScreenUsageToday(): MyUsageToday | null {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [savedFailed, setSavedFailed] = useState(false);
  const [view, setView] = useState<MyUsageToday | null>(null);
  const lastPushAt = useRef<number | null>(null);
  /** The settled numbers last shown in this page view. */
  const lastShown = useRef<ShownSettled | null>(null);
  const [reload, setReload] = useState(0);

  // Re-read the saved part after each successful push of this page.
  useEffect(
    () =>
      usageDebug.subscribe(() => {
      const push = usageDebug.snapshot().lastPush;
      if (push?.ok && push.at !== lastPushAt.current) {
        lastPushAt.current = push.at;
        setReload((n) => n + 1);
      }
    }),
    [],
  );

  // And every 30 s, for the stations' reports and the settled totals.
  useEffect(() => {
    const timer = setInterval(() => setReload((n) => n + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  // The saved part: this person's segments of the last shift-and-a-break, and the stations' reports on them.
  useEffect(() => {
    const controller = new AbortController();
    const askedAt = Date.now();
    const load = async () => {
      try {
        const res = await screenUsageService.getMine(
          // A margin either side, so a corrected clock never leaves an edge segment out.
          { from: new Date(askedAt - LOOKBACK_MS - FETCH_MARGIN_MS).toISOString(), to: new Date(askedAt + FETCH_MARGIN_MS).toISOString() },
          controller.signal,
        );
        const answeredAt = Date.now();
        // The server's clock at the middle of the round trip, minus ours.
        const skew = res.now - (askedAt + (answeredAt - askedAt) / HALF);
        if (res.settled !== undefined) {
          const shown = shownOf(res.settled);
          const drops = settledDrops(lastShown.current, shown);
          if (drops.length > 0) {
            // Settled time is final: this should not happen. Show the server's number anyway.
            console.warn("[screen-usage] the settled total went down for the same shift", { shift: shown.since, drops });
          }
          lastShown.current = shown;
        }
        setSaved({
          segments: res.segments,
          clock: Math.round(skew),
          rowSkew: Math.abs(skew) > SKEW_MIN_MS ? Math.round(skew / MS_PER_SECOND) : 0,
          verifyFrom: res.verify_from ?? null,
          factsFrom: res.facts_from ?? null,
          reporting: res.reporting_days
            ? Object.fromEntries(
                Object.entries(res.reporting_days).flatMap(([stationId, days]) => {
                  const room = res.rooms?.[stationId];
                  return room ? [[room, days] as const] : [];
                }),
              )
            : undefined,
          shiftGapMs: (res.shift_gap_seconds ?? DEFAULT_SHIFT_GAP_S) * MS_PER_SECOND,
          shiftMaxMs: (res.shift_max_seconds ?? DEFAULT_SHIFT_MAX_S) * MS_PER_SECOND,
          rooms: res.rooms ?? {},
          settled: res.settled,
        });
        setSavedFailed(false);
      } catch {
        if (!controller.signal.aborted) setSavedFailed(true);
      }
    };
    void load();
    return () => controller.abort();
  }, [reload]);

  // Every second: saved + this page's unsent segments + the stations' live rows, counted for the
  // current shift as the server will count them.
  const lastParity = useRef<number | null>(null);
  const stationSkews = useRef(new Map<string, number>());
  useEffect(() => {
    const update = () => {
      const snap = usageDebug.snapshot();
      const clock = saved?.clock ?? 0;
      // Everything below is on the server's clock.
      const now = snap.now + clock;
      const stations = new Map(
        [...stationLive.snapshot()].map(([room, st]) => {
          // One correction per station, changed only when the measure moves by more than its jitter:
          // a row must not move a second back and forth from one send to the next.
          const measured = stationSkewSeconds(st.at, st.receivedAt + clock);
          const kept = stationSkews.current.get(room);
          const skewS = kept !== undefined && Math.abs(measured - kept) < SKEW_JITTER_S ? kept : measured;
          stationSkews.current.set(room, skewS);
          return [room, { ...st, skewS, holds: st.live && snap.now - st.receivedAt < STATION_SILENT_MS }] as const;
        }),
      );
      const { segments, reporting, liveUntil: stationsUntil } = mirrorRows({
        saved: saved?.segments ?? [],
        rooms: saved?.rooms ?? {},
        own: [...snap.delivered, ...snap.pending],
        stations,
        clock,
        rowSkew: saved?.rowSkew ?? 0,
        now,
        reporting: saved?.reporting,
      });
      // The shift as the report chains it, from the same rows; nothing after its latest connected moment counts.
      const shift = currentShift(
        sessionsOf(segments),
        now,
        saved?.shiftGapMs ?? DEFAULT_SHIFT_GAP_S * MS_PER_SECOND,
        saved?.shiftMaxMs ?? DEFAULT_SHIFT_MAX_S * MS_PER_SECOND,
      );
      const settled = saved?.settled;
      // A connected station that reports facts today but whose live rows are not arriving (an older
      // page, a data channel down) could still take time away: then nothing past the server's
      // settled moment is counted, as before the live rows.
      const [dayStart, dayEnd] = workDayOf(Math.floor(now / MS_PER_SECOND)).map((sec) => sec * MS_PER_SECOND);
      const unheard = snap.probes.some(
        (p) =>
          p.connected &&
          !stations.get(p.room)?.holds &&
          (reporting?.[p.room] ?? []).some(([a, b]) => a <= dayStart && b >= dayEnd),
      );
      const liveUntil = unheard ? Math.min(stationsUntil, settled?.until ?? 0) : stationsUntil;
      // The server's shift when it sends one, so the page counts the same time as the server.
      const since = settled?.since ?? shift?.start ?? now;
      const end = shift?.end ?? now;
      const rules = { from: saved?.factsFrom ?? null, reporting };
      const verify = { from: saved?.verifyFrom ?? null, until: now - PROVISIONAL_MS };
      const totals = liveTotals(segments, { from: since, to: Math.min(liveUntil, end) }, verify, rules);
      const upToUntil = settled && settled.since !== null ? liveTotals(segments, { from: since, to: Math.min(settled.until, end) }, verify, rules) : null;
      if (settled && upToUntil && lastParity.current !== settled.until) {
        lastParity.current = settled.until;
        const diff = parityOf(settled, upToUntil);
        if (diff) console.warn("[screen-usage] live count differs from the server", { since, until: settled.until, server_vs_page: diff });
      }
      setView({
        totals,
        counted: countedOf(settled, totals, upToUntil, liveUntil, now, clock),
        now: nowState(snap.probes),
        at: snap.now,
        since: since - clock,
        savedFailed,
        lastPush: snap.lastPush,
        nextPushAt: snap.nextPushAt,
      });
    };
    update();
    const timer = setInterval(update, TICK_MS);
    return () => clearInterval(timer);
  }, [saved, savedFailed]);

  return view;
}
