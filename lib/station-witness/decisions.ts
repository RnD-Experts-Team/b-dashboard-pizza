/**
 * What the station page decides about itself, from facts only (shared contract §5,
 * docs/SCREEN-PROJECT.md §17). Pure functions and small state machines: no React, no
 * browser APIs, so every rule here is unit tested (decisions.test.ts).
 *
 * Principle: a missing fact never accuses anyone. `null` = unknown = no witness row and no
 * badge; only a proven fault is `hidden` / `silent` / `dead` / `missing`.
 */

import type { KitFacts, KitSpeaker } from "./kit-facts";

/**
 * The one volume threshold on the dashboard side (backend: SCREENS_MIN_VOLUME): below 30 % of
 * full scale, from the page's own level or the page level times the Windows endpoint level,
 * the station counts as not audible.
 */
export const MIN_AUDIBLE_LEVEL = 0.3;
/** Endpoint `level` is 0..100. */
const LEVEL_SCALE = 100;
/** The endpoint meter stayed at exactly 0 this long while a manager's speech was arriving: nothing came out. */
export const SILENT_OUTPUT_AFTER_MS = 10_000;
/** Kit `mic.zeroFor` (seconds) from which the station microphone is dead. */
export const DEAD_MIC_ZERO_SECONDS = 120;
const MS_PER_SECOND = 1_000;

/** Talk: speaking while the received audioLevel is at least this (0..1). */
export const TALK_MIN_LEVEL = 0.02;
/** Talk: a burst must last this long to count. */
export const TALK_MIN_BURST_MS = 300;
/** Talk: counted bursts closer than this are one stretch of talking. */
export const TALK_JOIN_GAP_MS = 1_500;
/** Video: frames must have been decoded within this window. */
export const VIDEO_WINDOW_MS = 2_000;

/* ── Display ───────────────────────────────────────────────────────────── */

export type DisplayReason = "tab_hidden" | "unfocused" | "windowed" | "no_monitor" | "display_off";

export interface DisplayDecision {
  value: "shown" | "hidden";
  reason: DisplayReason | null;
}

/**
 * With kit facts: hidden unless the station window is in front, fills its monitor, a monitor
 * exists and the display is not off (displayOn null = unknown = fine). Without kit facts:
 * hidden only when the browser itself says the page is hidden; otherwise unknown (null).
 */
export function decideDisplay(facts: KitFacts | null, visibility: DocumentVisibilityState | string): DisplayDecision | null {
  if (facts) {
    const d = facts.display;
    if (d.monitors < 1) return { value: "hidden", reason: "no_monitor" };
    if (d.displayOn === false) return { value: "hidden", reason: "display_off" };
    if (!d.front) return { value: "hidden", reason: "unfocused" };
    if (!d.fullscreen) return { value: "hidden", reason: "windowed" };
    return { value: "shown", reason: null };
  }
  return visibility === "hidden" ? { value: "hidden", reason: "tab_hidden" } : null;
}

/* ── Audio ─────────────────────────────────────────────────────────────── */

export type AudioReason =
  | "page_muted"
  | "page_low"
  | "no_speaker"
  | "speaker_muted"
  | "speaker_low"
  | "too_quiet"
  | "no_output";

export interface AudioDecision {
  value: "heard" | "silent";
  reason: AudioReason | null;
}

/** Chromium's label prefixes for the virtual "default" / "communications" outputs. */
const VIRTUAL_OUTPUT_PREFIXES = ["Default - ", "Communications - "];

/**
 * The Windows endpoint the page's audio goes to: the one named like the page's chosen output,
 * else the default endpoint (no choice, the browser's "default" output, or a label the kit
 * does not list under that exact name but that names the default one).
 */
export function outputEndpoint(speakers: KitSpeaker[], sinkLabel: string | null): KitSpeaker | null {
  const fallback = speakers.find((s) => s.default) ?? null;
  if (!sinkLabel) return fallback;
  const exact = speakers.find((s) => s.name === sinkLabel);
  if (exact) return exact;
  const prefix = VIRTUAL_OUTPUT_PREFIXES.find((p) => sinkLabel.startsWith(p));
  if (prefix) return speakers.find((s) => s.name === sinkLabel.slice(prefix.length)) ?? fallback;
  return null; // a chosen output that Windows no longer has: missing
}

export interface AudioInputs {
  /** The page plays at least one manager's microphone right now. */
  playing: boolean;
  /** The page has manager audio switched off (Sound off). */
  pageMuted: boolean;
  /** The page's playback level for manager audio, 0..1. */
  pageLevel: number;
  /** Fresh kit facts, or null. */
  facts: KitFacts | null;
  /** The label of the output the page chose; null = the default output. */
  sinkLabel: string | null;
  /**
   * Talking time (added up across bursts) during which the endpoint peak read exactly 0, since the
   * last time it read above 0 while talking (zeroPeakStep()).
   */
  zeroPeakWhileTalkMs: number;
}

/** The "nothing comes out" tally: talking time with the endpoint meter at exactly 0. */
export interface ZeroPeakTally {
  /** The first moment of the tally (the silent row is back-dated to it); null: nothing counted. */
  firstAt: number | null;
  /** Talking time with the meter at 0, added up across bursts. */
  ms: number;
  /** The previous reading was talking with the meter at 0, at this time (null: it was not). */
  lastAt: number | null;
}

export const NO_ZERO_PEAK: ZeroPeakTally = { firstAt: null, ms: 0, lastAt: null };
/** Readings further apart than this (a throttled page) add only this much. */
const ZERO_PEAK_MAX_STEP_MS = 2_000;

/**
 * One reading (about every second): while a talk burst is arriving and the endpoint meter reads
 * exactly 0, the time since the previous such reading is added; a pause in the talk (gaps of
 * any length) adds nothing and resets nothing. Only the meter above 0 while talking resets it.
 * `peak` null = no endpoint / no kit facts: unknown, nothing changes.
 */
export function zeroPeakStep(tally: ZeroPeakTally, at: number, talking: boolean, peak: number | null): ZeroPeakTally {
  if (!talking || peak === null) return tally.lastAt === null ? tally : { ...tally, lastAt: null };
  if (peak > 0) return NO_ZERO_PEAK;
  const step = tally.lastAt === null ? 0 : Math.min(Math.max(0, at - tally.lastAt), ZERO_PEAK_MAX_STEP_MS);
  return { firstAt: tally.firstAt ?? at, ms: tally.ms + step, lastAt: at };
}

/**
 * Only while the page plays manager audio (null otherwise). Silent on any proven reason;
 * heard when kit facts are fresh and nothing is wrong; unknown (null) without kit facts when
 * the page-side checks pass.
 */
export function decideAudio(input: AudioInputs): AudioDecision | null {
  if (!input.playing) return null;
  if (input.pageMuted) return { value: "silent", reason: "page_muted" };
  if (input.pageLevel < MIN_AUDIBLE_LEVEL) return { value: "silent", reason: "page_low" };
  if (!input.facts) return null;
  const endpoint = outputEndpoint(input.facts.speakers, input.sinkLabel);
  if (!endpoint) return { value: "silent", reason: "no_speaker" };
  if (endpoint.muted) return { value: "silent", reason: "speaker_muted" };
  if (endpoint.level < MIN_AUDIBLE_LEVEL * LEVEL_SCALE) return { value: "silent", reason: "speaker_low" };
  if ((input.pageLevel * endpoint.level) / LEVEL_SCALE < MIN_AUDIBLE_LEVEL) return { value: "silent", reason: "too_quiet" };
  if (input.zeroPeakWhileTalkMs >= SILENT_OUTPUT_AFTER_MS) return { value: "silent", reason: "no_output" };
  return { value: "heard", reason: null };
}

/* ── Microphone ────────────────────────────────────────────────────────── */

export interface MicDecision {
  value: "missing" | "dead";
  since: number;
}

/**
 * Only trouble: missing (no capture endpoint per the kit, or the browser cannot open the mic)
 * wins over dead (the kit's capture peak exactly 0 for 120 s, back-dated to when it began).
 * Without kit facts only the browser's "missing" is known.
 */
export function decideMic(facts: KitFacts | null, browserMissingSince: number | null, now: number): MicDecision | null {
  if (browserMissingSince !== null) return { value: "missing", since: browserMissingSince };
  if (!facts?.mic) return null;
  if (!facts.mic.present) return { value: "missing", since: now };
  if (facts.mic.zeroFor >= DEAD_MIC_ZERO_SECONDS) return { value: "dead", since: now - facts.mic.zeroFor * MS_PER_SECOND };
  return null;
}

/* ── Received audio level ──────────────────────────────────────────────── */

/**
 * The cumulative inbound-rtp audio counters of one receiver. Through the LiveKit SFU the
 * station gets no ssrc-audio-level header extension, so getSynchronizationSources() has no
 * audioLevel there; the decoded audio's own energy is what is measured (contract §5).
 */
export interface AudioCounters {
  totalAudioEnergy: number;
  totalSamplesDuration: number;
  totalSamplesReceived: number;
}

export interface AudioLevelReading {
  /** RMS level 0..1 over the interval; null = unknown (no new audio duration to measure). */
  level: number | null;
  /** New samples arrived since the previous reading. */
  fresh: boolean;
}

/** level = sqrt(Δ totalAudioEnergy / Δ totalSamplesDuration); fresh = totalSamplesReceived grew. */
export function audioLevelBetween(prev: AudioCounters | null, cur: AudioCounters | null): AudioLevelReading {
  if (!prev || !cur) return { level: null, fresh: false };
  const duration = cur.totalSamplesDuration - prev.totalSamplesDuration;
  const energy = cur.totalAudioEnergy - prev.totalAudioEnergy;
  const level = duration > 0 && energy >= 0 ? Math.min(1, Math.sqrt(energy / duration)) : null;
  return { level, fresh: cur.totalSamplesReceived > prev.totalSamplesReceived };
}

/** Speaking = fresh audio at TALK_MIN_LEVEL or above; an unknown level is never speaking (and never 0). */
export function isSpeaking(reading: AudioLevelReading): boolean {
  return reading.fresh && reading.level !== null && reading.level >= TALK_MIN_LEVEL;
}

/* ── Talk bursts ───────────────────────────────────────────────────────── */

export interface SegmentEvent {
  type: "open" | "close";
  /** When it really began / ended. */
  at: number;
}

export interface TalkTracker {
  /** One audioLevel sample (every 100 ms): `speaking` = level ≥ TALK_MIN_LEVEL on fresh audio. */
  sample(at: number, speaking: boolean): SegmentEvent[];
  /** The track went away: an open stretch ends where the speech ended. */
  end(): SegmentEvent[];
  isOpen(): boolean;
}

/**
 * Turns speaking samples into talk segments: a run of speaking samples counts once it lasts
 * TALK_MIN_BURST_MS (opened back-dated to the run's start); counted runs less than
 * TALK_JOIN_GAP_MS apart are one segment; it closes at the last speaking sample once the gap
 * is over. Short blips neither open nor extend a segment.
 */
export function createTalkTracker(): TalkTracker {
  let runStart: number | null = null;
  let runLast = 0;
  let seg: { start: number; end: number } | null = null;

  return {
    sample(at, speaking) {
      const events: SegmentEvent[] = [];
      if (speaking) {
        runStart ??= at;
        runLast = at;
        if (runLast - runStart >= TALK_MIN_BURST_MS) {
          if (seg && runStart - seg.end < TALK_JOIN_GAP_MS) {
            seg.end = runLast;
          } else {
            if (seg) events.push({ type: "close", at: seg.end });
            seg = { start: runStart, end: runLast };
            events.push({ type: "open", at: runStart });
          }
        }
      } else {
        runStart = null;
      }
      // A run that began inside the gap may still join: wait for it.
      const joining = runStart !== null && seg !== null && runStart - seg.end < TALK_JOIN_GAP_MS;
      if (seg && !joining && at - seg.end >= TALK_JOIN_GAP_MS) {
        events.push({ type: "close", at: seg.end });
        seg = null;
      }
      return events;
    },
    end() {
      runStart = null;
      if (!seg) return [];
      const at = seg.end;
      seg = null;
      return [{ type: "close", at }];
    },
    isOpen: () => seg !== null,
  };
}

/* ── Video arriving ────────────────────────────────────────────────────── */

export interface VideoTracker {
  /** One inbound-rtp sample (every 1 s); `frames` = framesDecoded, null = no stats / no track. */
  sample(at: number, frames: number | null): SegmentEvent[];
  end(): SegmentEvent[];
  isOpen(): boolean;
}

/**
 * Receiving = framesDecoded grew within the last VIDEO_WINDOW_MS. Opens at the sample that
 * showed the growth; closes at the last sample that did (the last proof frames arrived).
 */
export function createVideoTracker(): VideoTracker {
  let prev: number | null = null;
  let lastGrowthAt: number | null = null;
  let open = false;

  return {
    sample(at, frames) {
      const events: SegmentEvent[] = [];
      if (frames !== null && prev !== null && frames > prev) lastGrowthAt = at;
      prev = frames;
      const receiving = lastGrowthAt !== null && at - lastGrowthAt <= VIDEO_WINDOW_MS;
      if (receiving && !open) {
        open = true;
        events.push({ type: "open", at: lastGrowthAt as number });
      } else if (!receiving && open) {
        open = false;
        events.push({ type: "close", at: lastGrowthAt as number });
      }
      return events;
    },
    end() {
      prev = null;
      if (!open) return [];
      open = false;
      return [{ type: "close", at: lastGrowthAt as number }];
    },
    isOpen: () => open,
  };
}
