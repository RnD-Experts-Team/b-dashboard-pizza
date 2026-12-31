"use client";

import { useEffect, useRef, useState } from "react";
import { screenUsageService } from "@/lib/api/services/screen-usage.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import { usageDebug, usageRecorder, type ProbeDiagnostics, type RecorderSnapshot } from "@/lib/screen-usage/recorder";
import type { LiveTotals } from "@/lib/screen-usage/live-totals";
import { liveCount, type CountedNumbers, type Saved } from "@/lib/screen-usage/live-count";
import { notCountingNow, withSample, type CountSample, type LostReason, type LostReasons } from "@/lib/screen-usage/not-counting";
import { settledDrops, shownOf, type ShownSettled } from "@/lib/screen-usage/settled";
import { stationLive } from "@/lib/screen-usage/station-live";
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
 * station that goes quiet pauses the count at its latest send (never a step back); one that
 * reports facts but sends no live rows (an older page) holds it at the server's settled moment.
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
/** The server corrects a clock the page measured as off by this much or more (StationLinkController::MEASURED_SKEW_MIN_SECONDS). */
const SKEW_MIN_MS = 5_000;
const HALF = 2;
const FETCH_MARGIN_MS = 60 * 60_000;
/** The saved part (with the stations' reports and the settled totals) is re-read this often. */
const REFRESH_MS = 60_000;
/** After failed reads the next one waits longer, up to this: a struggling server is not hammered. */
const REFRESH_MAX_MS = 5 * 60_000;
/** The last answer is kept in the browser this long, so a reload while the server struggles still shows it. */
const KEEP_ANSWER_MS = 30 * 60_000;
const ANSWER_KEY = "screen-usage:mine";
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

export type { CountedNumbers };

export interface MyUsageToday {
  /** The live count: the breakdown, a live estimate. */
  totals: LiveTotals;
  /** The numbers the counter shows: settled when the server sends them. */
  counted: CountedNumbers;
  now: MyUsageNow;
  /**
   * Why a face on camera is not being counted right now (lib/screen-usage/not-counting.ts); null:
   * it is. The banner then says so instead of "counted as present".
   */
  notCounting: LostReason | null;
  /** Why a face's time did not count so far this shift (s), by reason. */
  reasons: LostReasons;
  /** When these numbers were counted, ms. */
  at: number;
  /** Start of the current shift, ms (now when not on a shift). */
  since: number;
  /** The saved part could not be read: totals cover this page's visit only. */
  savedFailed: boolean;
  lastPush: RecorderSnapshot["lastPush"];
  nextPushAt: number | null;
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

/** Whose answer a kept one is: the signed-in user's id (another user on this browser must not see it). */
const answerOwner = () => String(useAuthStore.getState().user?.id ?? "");

/** Keeps the last answer in this browser (best effort: a full or blocked storage just skips it). */
function keepAnswer(answer: Saved) {
  try {
    localStorage.setItem(ANSWER_KEY, JSON.stringify({ at: Date.now(), owner: answerOwner(), answer }));
  } catch {
    /* storage full or blocked */
  }
}

/** The answer kept from before a reload, when it is recent and this user's. */
function readAnswer(): Saved | null {
  try {
    const kept = JSON.parse(localStorage.getItem(ANSWER_KEY) ?? "null") as { at: number; owner: string; answer: Saved } | null;
    if (!kept || Date.now() - kept.at > KEEP_ANSWER_MS || !kept.owner || kept.owner !== answerOwner()) return null;
    return kept.answer;
  } catch {
    return null;
  }
}

/** station id → days, re-keyed by the station's room. */
function byRoom(byStation: Record<string, [number, number][]>, rooms: Record<string, string> | undefined): Record<string, [number, number][]> {
  return Object.fromEntries(
    Object.entries(byStation).flatMap(([stationId, days]) => {
      const room = rooms?.[stationId];
      return room ? [[room, days] as const] : [];
    }),
  );
}

export function useMyScreenUsageToday(): MyUsageToday | null {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [savedFailed, setSavedFailed] = useState(false);
  const [view, setView] = useState<MyUsageToday | null>(null);
  /** The settled numbers last shown in this page view. */
  const lastShown = useRef<ShownSettled | null>(null);
  const [reload, setReload] = useState(0);

  // The answer kept from before a reload: shown at once, replaced by the next read.
  useEffect(() => {
    const kept = readAnswer();
    if (kept) setSaved((current) => current ?? kept);
  }, []);

  // The saved part: this person's segments of the last shift-and-a-break, and the stations' reports on them.
  // Read every REFRESH_MS; after a failed read, twice as long each time up to REFRESH_MAX_MS.
  const failures = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    const askedAt = Date.now();
    let next: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = () => {
      const wait = Math.min(REFRESH_MAX_MS, REFRESH_MS * 2 ** failures.current);
      next = setTimeout(() => setReload((n) => n + 1), wait);
    };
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
        // The pushes send it, so a push held up in a busy server is not taken for a wrong clock.
        usageRecorder.setClockOffset(Math.round(skew), answeredAt);
        if (res.settled !== undefined) {
          const shown = shownOf(res.settled);
          const drops = settledDrops(lastShown.current, shown);
          if (drops.length > 0) {
            // Settled time is final: this should not happen. Show the server's number anyway.
            console.warn("[screen-usage] the settled total went down for the same shift", { shift: shown.since, drops });
          }
          lastShown.current = shown;
        }
        const answer: Saved = {
          segments: res.segments,
          clock: Math.round(skew),
          rowSkew: Math.abs(skew) >= SKEW_MIN_MS ? Math.round(skew / MS_PER_SECOND) : 0,
          verifyFrom: res.verify_from ?? null,
          factsFrom: res.facts_from ?? null,
          strictFrom: res.strict_from ?? null,
          hear: res.hear_days ? byRoom(res.hear_days, res.rooms) : undefined,
          speak: res.speak_days,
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
        };
        setSaved(answer);
        keepAnswer(answer);
        setSavedFailed(false);
        failures.current = 0;
        scheduleNext();
      } catch {
        if (controller.signal.aborted) return;
        failures.current += 1;
        // A read that failed keeps the last answer (this visit's, or the one kept from before a reload).
        setSavedFailed(true);
        scheduleNext();
      }
    };
    void load();
    return () => {
      controller.abort();
      if (next) clearTimeout(next);
    };
  }, [reload]);

  // Every second: saved + this page's unsent segments + the stations' live rows, counted for the
  // current shift as the server will count them.
  const lastParity = useRef<number | null>(null);
  const stationSkews = useRef(new Map<string, number>());
  const countSamples = useRef<CountSample[]>([]);
  useEffect(() => {
    const update = () => {
      // Until the server's part has been read (or could not be), this page knows only its own
      // journal: numbers from it alone would be lower than the ones shown before a reload.
      if (!saved && !savedFailed) return;
      const snap = usageDebug.snapshot();
      const { totals, counted, reasons, since, clock, parity } = liveCount({
        saved,
        own: [...snap.delivered, ...snap.pending],
        probes: snap.probes,
        stations: stationLive.snapshot(),
        pageNow: snap.now,
        stationSkews: stationSkews.current,
        lastParityUntil: lastParity.current,
      });
      if (parity) {
        lastParity.current = parity.until;
        if (parity.diff) console.warn("[screen-usage] live count differs from the server", { since, until: parity.until, server_vs_page: parity.diff });
      }
      countSamples.current = withSample(countSamples.current, { at: snap.now, connected: totals.connected, reasons });
      setView({
        totals,
        counted,
        now: nowState(snap.probes),
        notCounting: notCountingNow(countSamples.current),
        reasons,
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
