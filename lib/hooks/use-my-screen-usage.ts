"use client";

import { useEffect, useRef, useState } from "react";
import { screenUsageService } from "@/lib/api/services/screen-usage.service";
import { usageDebug, type ProbeDiagnostics, type RecorderSnapshot } from "@/lib/screen-usage/recorder";
import { liveTotals, type CountedSegment, type LiveTotals } from "@/lib/screen-usage/live-totals";
import type { MyUsageSegment } from "@/lib/screen-usage/types";

/**
 * The signed-in person's Screen Project time in their CURRENT SHIFT, live to the second:
 *   saved  = their segments ScreensPizza already holds (every tab, every device), and
 *            what the stations reported while they were connected to them,
 *   +      = what this page recorded and has not sent yet (the recorder's journal),
 * merged by segment id (this page's copy is the newer one) and counted with the
 * report's own rules (live-totals.ts), two-way verification included.
 *
 * The shift is the report's (ScreenUsageReport::SHIFT_GAP / SHIFT_MAX): connected
 * time chained across breaks shorter than the gap, no longer than the maximum. It
 * is what Boots on the Ground counts on one work day, so the two show the same.
 * A shift crosses midnight; a calendar day would not match the report.
 *
 * The newest minutes are not judged yet: the stations send their reports once a
 * minute, so time after `now − PROVISIONAL_MS` counts on this page's word until
 * the next refresh brings the stations' side.
 *
 * Read-only: nothing here is sent anywhere or fed back to the recorder, so the
 * view can't change what is recorded. The saved part is re-read after every
 * push of this page and every minute.
 */

const TICK_MS = 1_000;
const MS_PER_SECOND = 1_000;
/** The server only corrects a client clock that is off by more than this (ScreenUsageController::store). */
const SKEW_TOLERANCE_MS = 5_000;
const HALF = 2;
const FETCH_MARGIN_MS = 60 * 60_000;
/** The saved part (with the stations' reports) is re-read this often. */
const REFRESH_MS = 60_000;
/** Time newer than this is not judged by the stations yet (they report once a minute). */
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

export interface MyUsageToday {
  totals: LiveTotals;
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
  offset: number;
  verifyFrom: number | null;
  factsFrom: number | null;
  /** room → reporting days (ms), when the server sends them. */
  reporting: Record<string, [number, number][]> | undefined;
  shiftGapMs: number;
  shiftMaxMs: number;
  rooms: Record<string, string>;
}

/**
 * Where the current shift began, from the person's connected time (ms, merged or not):
 * chained across breaks shorter than `gapMs`, cut every `maxMs`. null: not on a shift
 * (nothing connected within the last `gapMs`).
 */
export function currentShiftStart(sessions: [number, number][], now: number, gapMs: number, maxMs: number): number | null {
  const sorted = [...sessions].filter(([a, b]) => b > a && a <= now).sort((x, y) => x[0] - y[0]);
  const last = sorted.reduce<{ start: number; end: number } | null>((shift, [a, b]) => {
    const next = !shift || a - shift.end >= gapMs ? { start: a, end: b } : { start: shift.start, end: Math.max(shift.end, b) };
    // Too long: every full `maxMs` past the start begins the next shift.
    const length = next.end - next.start;
    return length > maxMs ? { start: next.start + Math.floor((length - 1) / maxMs) * maxMs, end: next.end } : next;
  }, null);
  return last && now - last.end < gapMs ? last.start : null;
}

const shiftIso = (iso: string, ms: number) => (ms === 0 ? iso : new Date(Date.parse(iso) + ms).toISOString());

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

  // And every minute, for the stations' reports.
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
        setSaved({
          segments: res.segments,
          offset: Math.abs(skew) > SKEW_TOLERANCE_MS ? Math.round(skew) : 0,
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
        });
        setSavedFailed(false);
      } catch {
        if (!controller.signal.aborted) setSavedFailed(true);
      }
    };
    void load();
    return () => controller.abort();
  }, [reload]);

  // Every second: saved + this page's unsent segments, counted for the current shift.
  useEffect(() => {
    const update = () => {
      const snap = usageDebug.snapshot();
      const offset = saved?.offset ?? 0;
      // Server segments name their station by id; this page's own segments by room.
      const byId = new Map<string, CountedSegment>(
        saved?.segments.map((s) => [
          s.id.toLowerCase(),
          { ...s, room: s.station_id === null || s.station_id === undefined ? null : (saved.rooms[String(s.station_id)] ?? null) },
        ]) ?? [],
      );
      [...snap.delivered, ...snap.pending].forEach((s) => {
        // As the server will save it: talking capped at the segment's whole seconds (ScreenUsageController::store).
        const seconds = Math.trunc((Date.parse(s.ended_at) - Date.parse(s.started_at)) / MS_PER_SECOND);
        byId.set(s.id.toLowerCase(), {
          ...s,
          started_at: shiftIso(s.started_at, offset),
          ended_at: shiftIso(s.ended_at, offset),
          talking_seconds: Math.min(s.talking_seconds, seconds),
        });
      });
      // Everything below is on the server's clock.
      const now = snap.now + offset;
      const segments = [...byId.values()];
      const sessions = segments
        .filter((s) => s.kind === "session" && s.surface !== "station")
        .map((s): [number, number] => [Date.parse(s.started_at), Date.parse(s.ended_at)]);
      const since =
        currentShiftStart(sessions, now, saved?.shiftGapMs ?? DEFAULT_SHIFT_GAP_S * MS_PER_SECOND, saved?.shiftMaxMs ?? DEFAULT_SHIFT_MAX_S * MS_PER_SECOND) ??
        now;
      setView({
        totals: liveTotals(
          segments,
          { from: since, to: now + TICK_MS },
          { from: saved?.verifyFrom ?? null, until: now - PROVISIONAL_MS },
          { from: saved?.factsFrom ?? null, reporting: saved?.reporting },
        ),
        now: nowState(snap.probes),
        at: snap.now,
        since: since - offset,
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
