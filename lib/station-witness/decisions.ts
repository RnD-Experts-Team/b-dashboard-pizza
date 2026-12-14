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

/** Talk: a 100 ms sample is voiced when the received level is at least this (0..1, about -40 dBFS). */
export const TALK_MIN_LEVEL = 0.01;
/** Talk: one level sample covers this long (the station samples every 100 ms). */
export const TALK_SAMPLE_MS = 100;
/** Talk: the window a stretch opens in (5 samples of 100 ms). */
export const TALK_OPEN_WINDOW_SAMPLES = 5;
/** Talk: voiced samples within the window that open a stretch (3 of the last 5). */
export const TALK_OPEN_VOICED = 3;
/** Talk: an open stretch closes this long after its last voiced sample. */
export const TALK_JOIN_GAP_MS = 1_500;
/** Video: frames must have been decoded within this window. */
export const VIDEO_WINDOW_MS = 2_000;
/**
 * Hear: an open stretch closes once the manager's decoded audio samples have not advanced for
 * this long (10 polls of TALK_SAMPLE_MS; one poll can read stats the browser has not refreshed yet).
 */
export const HEAR_STALL_MS = 1_000;
/**
 * Hear: polls further apart than this (the station PC slept, the page froze or was throttled) are
 * not one continuous look. The polls run every TALK_SAMPLE_MS (100 ms; 200-300 ms when a getStats
 * is still pending, since a busy poll is skipped), so 2 s is 20 missed polls.
 */
export const HEAR_MAX_POLL_GAP_MS = 2_000;
/**
 * Video: the same for the 1 s video polls. 2.5 s, not 2 s: one poll skipped while a getStats is
 * pending already puts 2 s (plus jitter) between two readings.
 */
export const VIDEO_MAX_POLL_GAP_MS = 2_500;
/** A getStats() that has not settled by then is given up on, so a hung promise never blocks the next polls. */
export const STATS_TIMEOUT_MS = 2_000;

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
  /** Includes the samples the decoder made up (concealment) when packets stop. */
  totalSamplesReceived: number;
  /** inbound-rtp packetsReceived; absent when the stats do not carry it. */
  packetsReceived?: number;
  /** inbound-rtp concealedSamples (part of totalSamplesReceived); absent when not carried. */
  concealedSamples?: number;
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

/** Real decoded samples: received minus concealed; null when either counter is missing. */
function realSamplesOf(c: AudioCounters): number | null {
  return typeof c.concealedSamples === "number" ? c.totalSamplesReceived - c.concealedSamples : null;
}

const grew = (prev: number | null | undefined, cur: number | null | undefined): boolean =>
  typeof prev === "number" && typeof cur === "number" && cur > prev;

/**
 * The manager's audio really ARRIVES (hear): RTP packets came in (packetsReceived grew) AND real,
 * not concealed, samples were decoded (totalSamplesReceived - concealedSamples grew). The decoder
 * keeps adding concealment samples to totalSamplesReceived after packets stop, so that counter on
 * its own stays "fresh" with nothing arriving. A missing counter (either side) = not arriving.
 */
export function audioArriving(prev: AudioCounters | null, cur: AudioCounters | null): boolean {
  if (!prev || !cur) return false;
  return grew(prev.packetsReceived, cur.packetsReceived) && grew(realSamplesOf(prev), realSamplesOf(cur));
}

/** Voiced = fresh audio at TALK_MIN_LEVEL or above; an unknown level is never voiced (and never 0). */
export function isSpeaking(reading: AudioLevelReading): boolean {
  return reading.fresh && reading.level !== null && reading.level >= TALK_MIN_LEVEL;
}

/* ── Talk stretches ────────────────────────────────────────────────────── */

export interface SegmentEvent {
  type: "open" | "close";
  /** When it really began / ended. */
  at: number;
}

export interface TalkTracker {
  /** One level sample (every 100 ms): `voiced` = level ≥ TALK_MIN_LEVEL on fresh audio. */
  sample(at: number, voiced: boolean): SegmentEvent[];
  /** The track went away: an open stretch ends where the speech ended. */
  end(): SegmentEvent[];
  isOpen(): boolean;
}

/**
 * Turns voiced samples into talk stretches (contract 2 §A). Speech dips between syllables and
 * words, so no unbroken run is required:
 *  - a stretch OPENS when TALK_OPEN_VOICED of the last TALK_OPEN_WINDOW_SAMPLES samples (a
 *    500 ms window) are voiced, back-dated to the first voiced sample in that window;
 *  - inside it, unvoiced samples end nothing; it CLOSES once TALK_JOIN_GAP_MS have passed since
 *    the last voiced sample, ending at that sample (the decoder's fading tail already makes the
 *    last voiced samples run a little long, so nothing is added: end-to-end test, +0.26 s mean otherwise).
 * Samples further back than the window's span (a throttled page) are not counted in the window.
 */
export function createTalkTracker(): TalkTracker {
  const windowSpanMs = TALK_OPEN_WINDOW_SAMPLES * TALK_SAMPLE_MS;
  let recent: { at: number; voiced: boolean }[] = [];
  let lastVoiced: number | null = null;
  let open = false;

  const closeAt = (): number => lastVoiced as number;

  return {
    sample(at, voiced) {
      const events: SegmentEvent[] = [];
      if (open && at - (lastVoiced as number) >= TALK_JOIN_GAP_MS) {
        events.push({ type: "close", at: closeAt() });
        open = false;
        recent = [];
      }
      if (voiced) lastVoiced = at;
      recent = [...recent, { at, voiced }]
        .slice(-TALK_OPEN_WINDOW_SAMPLES)
        .filter((s) => at - s.at < windowSpanMs);
      if (!open) {
        const voicedInWindow = recent.filter((s) => s.voiced);
        if (voicedInWindow.length >= TALK_OPEN_VOICED) {
          open = true;
          events.push({ type: "open", at: voicedInWindow[0].at });
        }
      }
      return events;
    },
    end() {
      recent = [];
      if (!open) return [];
      open = false;
      return [{ type: "close", at: closeAt() }];
    },
    isOpen: () => open,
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
 * Polls more than VIDEO_MAX_POLL_GAP_MS apart (a sleep, a frozen page) close an open stretch at
 * its last proof before the gap; the first poll after it is only a baseline.
 */
export function createVideoTracker(): VideoTracker {
  let prev: number | null = null;
  let lastGrowthAt: number | null = null;
  let lastPollAt: number | null = null;
  let open = false;

  return {
    sample(at, frames) {
      const events: SegmentEvent[] = [];
      const gap = lastPollAt !== null && at - lastPollAt > VIDEO_MAX_POLL_GAP_MS;
      lastPollAt = at;
      if (gap) {
        // Nothing was watched in between: an open stretch ends at its last proof, and growth that
        // spans the gap proves nothing about now. This poll is only the new baseline.
        prev = frames;
        if (!open) return events;
        open = false;
        return [{ type: "close", at: lastGrowthAt as number }];
      }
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
      lastPollAt = null;
      if (!open) return [];
      open = false;
      return [{ type: "close", at: lastGrowthAt as number }];
    },
    isOpen: () => open,
  };
}

/* ── Audio arriving (hear) ─────────────────────────────────────────────── */

export interface HearTracker {
  /**
   * One poll (every TALK_SAMPLE_MS): `advanced` = audioArriving() between the previous poll of the
   * same receiver and this one (packets and real decoded samples grew); null = the track is not
   * subscribed, muted, or has no stats (it is not arriving at all).
   */
  sample(at: number, advanced: boolean | null): SegmentEvent[];
  /** The manager left / the page goes away: an open stretch ends at the last advancing poll. */
  end(): SegmentEvent[];
  isOpen(): boolean;
}

/**
 * The manager's audio ARRIVES, whatever its level: opens at a poll whose samples advanced;
 * closes, back-dated to the last advancing poll, once they stop for HEAR_STALL_MS or at once
 * when the track is no longer received.
 * Polls more than HEAR_MAX_POLL_GAP_MS apart (the station PC slept or the page froze) are not one
 * look: an open stretch closes at its last advancing poll before the gap (the previous poll, or
 * earlier if that one had already stalled), and the first poll after the gap is only a baseline,
 * since its growth may have happened at any moment in the gap. The next poll that grows opens.
 */
export function createHearTracker(): HearTracker {
  let lastAdvanceAt: number | null = null;
  let lastPollAt: number | null = null;
  let open = false;

  const close = (): SegmentEvent[] => {
    open = false;
    return [{ type: "close", at: lastAdvanceAt as number }];
  };

  return {
    sample(at, advanced) {
      const gap = lastPollAt !== null && at - lastPollAt > HEAR_MAX_POLL_GAP_MS;
      lastPollAt = at;
      if (gap) return open ? close() : [];
      if (advanced) {
        lastAdvanceAt = at;
        if (open) return [];
        open = true;
        return [{ type: "open", at }];
      }
      if (!open) return [];
      if (advanced === null || at - (lastAdvanceAt as number) > HEAR_STALL_MS) return close();
      return [];
    },
    end() {
      lastPollAt = null;
      return open ? close() : [];
    },
    isOpen: () => open,
  };
}

/* ── Stats that never answer ───────────────────────────────────────────── */

/** `promise`, or `fallback` once `ms` have passed without it settling (a rejection is `fallback` too). */
export async function settleWithin<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
