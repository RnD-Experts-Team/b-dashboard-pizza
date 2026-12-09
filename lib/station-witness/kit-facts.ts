/**
 * The station kit's local facts (shared contract §2): the StationKiosk watchdog on the
 * station PC serves `http://127.0.0.1:47613/facts` with what Windows itself says about the
 * station page's window, the monitors, the speakers and the microphone. Pure: no React, no
 * fetch, so the decisions built on it can be tested offline.
 */

/** The watchdog's local listener (loopback only). Also listed in the station page's CSP (next.config.ts). */
export const KIT_ORIGIN = "http://127.0.0.1:47613";
export const KIT_FACTS_URL = `${KIT_ORIGIN}/facts`;
export const KIT_PAGE_URL = `${KIT_ORIGIN}/page`;
/** Facts older than this are no facts at all. */
export const KIT_FACTS_FRESH_MS = 5_000;

export interface KitDisplayFacts {
  /** The station browser window (not the [station-media] one) is the foreground window. */
  front: boolean;
  /** That window exactly covers its monitor. */
  fullscreen: boolean;
  /** How many monitors Windows has (SM_CMONITORS). */
  monitors: number;
  /** null: unknown; false: the console display is off. */
  displayOn: boolean | null;
}

export interface KitSpeaker {
  /** The endpoint's friendly name: the same string Chromium shows as MediaDeviceInfo.label. */
  name: string;
  default: boolean;
  muted: boolean;
  /** Endpoint master volume, 0..100. */
  level: number;
  /** Highest meter peak over the last 2 s, 0..1. */
  peak: number;
}

export interface KitMic {
  name: string;
  present: boolean;
  muted: boolean;
  peak: number;
  /** Seconds the capture peak has been exactly 0.0 without a break (0 when it is not). */
  zeroFor: number;
}

export interface KitFacts {
  v: number;
  /** KIT_VERSION, `YYYY.MM.DD.N`. */
  kit: string;
  /** ISO time the watchdog read these facts. */
  at: string;
  display: KitDisplayFacts;
  speakers: KitSpeaker[];
  /** null: not reported (unknown). No capture endpoint is `present: false`. */
  mic: KitMic | null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

const num = (value: unknown, fallback = 0): number => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
const str = (value: unknown): string => (typeof value === "string" ? value : "");

function speakerOf(raw: unknown): KitSpeaker | null {
  const s = record(raw);
  if (!s || typeof s.name !== "string") return null;
  return { name: s.name, default: s.default === true, muted: s.muted === true, level: num(s.level), peak: num(s.peak) };
}

function micOf(raw: unknown): KitMic | null {
  const m = record(raw);
  if (!m) return null;
  return { name: str(m.name), present: m.present !== false, muted: m.muted === true, peak: num(m.peak), zeroFor: num(m.zeroFor) };
}

/**
 * Reads a `/facts` answer; null when it is not a usable v1 answer. A field this build does not
 * know is ignored; a missing display fact reads as "fine" (only a proven fault counts).
 */
export function parseKitFacts(raw: unknown): KitFacts | null {
  const facts = record(raw);
  if (!facts || num(facts.v) < 1) return null;
  const display = record(facts.display);
  if (!display) return null;
  return {
    v: num(facts.v),
    kit: str(facts.kit),
    at: str(facts.at),
    display: {
      front: display.front !== false,
      fullscreen: display.fullscreen !== false,
      monitors: num(display.monitors, 1),
      displayOn: typeof display.displayOn === "boolean" ? display.displayOn : null,
    },
    speakers: Array.isArray(facts.speakers)
      ? facts.speakers.map(speakerOf).filter((s): s is KitSpeaker => s !== null)
      : [],
    mic: micOf(facts.mic),
  };
}

/**
 * Fresh = received less than 5 s ago AND read by the watchdog less than 5 s ago (same PC, same
 * clock). An `at` this build cannot read is judged by the receive time alone.
 */
export function isFresh(facts: KitFacts | null, receivedAt: number, now: number): facts is KitFacts {
  if (!facts || now - receivedAt >= KIT_FACTS_FRESH_MS) return false;
  const readAt = Date.parse(facts.at);
  return Number.isNaN(readAt) || Math.abs(now - readAt) < KIT_FACTS_FRESH_MS;
}
