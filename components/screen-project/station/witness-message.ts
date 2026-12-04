/**
 * The `station-witness` LiveKit data message: what the station says about
 * itself to everyone in its room, every 5 s and on change (reliable).
 * Receivers check `type`, not the topic (the convention in screen-tile.tsx:
 * the topic can arrive undefined with some LiveKit server versions).
 */

export const STATION_WITNESS_TYPE = "station-witness";
export const STATION_WITNESS_TOPIC = "station-witness";
export const STATION_WITNESS_VERSION = 1;
/** The station repeats its message this often. */
export const STATION_WITNESS_REPEAT_MS = 5_000;
/** No message for this long = the station runs the old page (or is gone): show nothing. */
export const STATION_WITNESS_STALE_MS = 20_000;

export type WitnessDisplay = "shown" | "hidden";
export type WitnessDisplayReason = "tab_hidden" | "unfocused" | "windowed" | "no_monitor";
export type WitnessAudio = "heard" | "silent" | "unknown";
export type WitnessCamera = "ok" | "covered" | "missing" | "unknown";
export type WitnessMic = "ok" | "missing" | "dead";

export interface StationWitnessMsg {
  type: typeof STATION_WITNESS_TYPE;
  v: number;
  display: WitnessDisplay;
  displayReason: WitnessDisplayReason | null;
  audio: WitnessAudio;
  camera: WitnessCamera;
  mic: WitnessMic;
  /** The default audio output's name (null: none, or unknown). */
  speaker: string | null;
  /** The station's clock when it was sent (ms). */
  at: number;
}

const DISPLAYS: readonly string[] = ["shown", "hidden"];
const AUDIOS: readonly string[] = ["heard", "silent", "unknown"];
const CAMERAS: readonly string[] = ["ok", "covered", "missing", "unknown"];
const MICS: readonly string[] = ["ok", "missing", "dead"];
const REASONS: readonly string[] = ["tab_hidden", "unfocused", "windowed", "no_monitor"];

/** Reads a data-channel payload; null when it is not a well-formed witness message. */
export function parseStationWitnessMsg(payload: Uint8Array): StationWitnessMsg | null {
  try {
    const msg = JSON.parse(new TextDecoder().decode(payload)) as Record<string, unknown> | null;
    if (!msg || msg.type !== STATION_WITNESS_TYPE) return null;
    if (typeof msg.display !== "string" || !DISPLAYS.includes(msg.display)) return null;
    return {
      type: STATION_WITNESS_TYPE,
      v: typeof msg.v === "number" ? msg.v : STATION_WITNESS_VERSION,
      display: msg.display as WitnessDisplay,
      displayReason:
        typeof msg.displayReason === "string" && REASONS.includes(msg.displayReason)
          ? (msg.displayReason as WitnessDisplayReason)
          : null,
      // A value this version doesn't know is "unknown", never a false accusation.
      audio: typeof msg.audio === "string" && AUDIOS.includes(msg.audio) ? (msg.audio as WitnessAudio) : "unknown",
      camera: typeof msg.camera === "string" && CAMERAS.includes(msg.camera) ? (msg.camera as WitnessCamera) : "unknown",
      mic: typeof msg.mic === "string" && MICS.includes(msg.mic) ? (msg.mic as WitnessMic) : "ok",
      speaker: typeof msg.speaker === "string" ? msg.speaker : null,
      at: typeof msg.at === "number" ? msg.at : Date.now(),
    };
  } catch {
    return null; // not JSON — another message
  }
}
