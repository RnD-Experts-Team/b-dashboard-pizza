/**
 * The `station-witness` LiveKit data message: what the station says about
 * itself to everyone in its room, every 5 s and on change (reliable).
 * Receivers check `type`, not the topic (the convention in screen-tile.tsx:
 * the topic can arrive undefined with some LiveKit server versions).
 *
 * It carries the same fact-based decisions as the witness journal
 * (lib/station-witness/decisions.ts). A badge is only ever shown for a proven fault:
 * an unknown display is sent as "shown" (older manager pages accept only shown | hidden),
 * an unknown speaker as "unknown", a fine mic as "ok".
 *
 * `video` (contract 2 §E, optional): per manager user id, whether the station receives that
 * manager's camera video (inbound frames decoded in the last 2 s). A manager is listed only once
 * the station has watched their video long enough to tell. Older station pages don't send it:
 * then nothing is shown about it.
 *
 * `hear` (optional): per manager user id, whether the station receives that manager's microphone
 * audio (decoded samples arriving, whatever the level), listed once the station has received the
 * manager's unmuted mic for 2 s. Parsed like `video`; absent from older station pages.
 */

export const STATION_WITNESS_TYPE = "station-witness";
export const STATION_WITNESS_TOPIC = "station-witness";
export const STATION_WITNESS_VERSION = 1;
/** The station repeats its message this often. */
export const STATION_WITNESS_REPEAT_MS = 5_000;
/** No message for this long = the station runs the old page (or is gone): show nothing. */
export const STATION_WITNESS_STALE_MS = 20_000;

export type WitnessDisplay = "shown" | "hidden";
export type WitnessDisplayReason = "tab_hidden" | "unfocused" | "windowed" | "no_monitor" | "display_off";
export type WitnessAudio = "heard" | "silent" | "unknown";
/** Why the speaker is silent (AudioReason in decisions.ts). */
export type WitnessAudioReason =
  | "page_muted"
  | "page_low"
  | "no_speaker"
  | "speaker_muted"
  | "speaker_low"
  | "too_quiet"
  | "no_output";
export type WitnessCamera = "ok" | "covered" | "missing" | "unknown";
export type WitnessMic = "ok" | "missing" | "dead";

export interface StationWitnessMsg {
  type: typeof STATION_WITNESS_TYPE;
  v: number;
  display: WitnessDisplay;
  displayReason: WitnessDisplayReason | null;
  audio: WitnessAudio;
  /** Set with audio "silent" (absent from an older station page). */
  audioReason?: WitnessAudioReason | null;
  camera: WitnessCamera;
  mic: WitnessMic;
  /** The default audio output's name (null: none, or unknown). */
  speaker: string | null;
  /** Per manager user id: the station receives that manager's video. Absent from an older station page. */
  video?: Record<string, boolean>;
  /** Per manager user id: the station receives that manager's microphone audio. Absent from an older station page. */
  hear?: Record<string, boolean>;
  /** The station's clock when it was sent (ms). */
  at: number;
}

const DISPLAYS: readonly string[] = ["shown", "hidden"];
const AUDIOS: readonly string[] = ["heard", "silent", "unknown"];
const CAMERAS: readonly string[] = ["ok", "covered", "missing", "unknown"];
const MICS: readonly string[] = ["ok", "missing", "dead"];
const REASONS: readonly string[] = ["tab_hidden", "unfocused", "windowed", "no_monitor", "display_off"];
const AUDIO_REASONS: readonly string[] = ["page_muted", "page_low", "no_speaker", "speaker_muted", "speaker_low", "too_quiet", "no_output"];

/** The `video` / `hear` map: only user-id keys with boolean values; undefined when absent or malformed. */
function videoMapOf(value: unknown): Record<string, boolean> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as Record<string, unknown>).filter(
    (entry): entry is [string, boolean] => typeof entry[1] === "boolean" && entry[0] !== "" && [...entry[0]].every((ch) => ch >= "0" && ch <= "9"),
  );
  return Object.fromEntries(entries);
}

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
      audioReason:
        typeof msg.audioReason === "string" && AUDIO_REASONS.includes(msg.audioReason)
          ? (msg.audioReason as WitnessAudioReason)
          : null,
      camera: typeof msg.camera === "string" && CAMERAS.includes(msg.camera) ? (msg.camera as WitnessCamera) : "unknown",
      mic: typeof msg.mic === "string" && MICS.includes(msg.mic) ? (msg.mic as WitnessMic) : "ok",
      speaker: typeof msg.speaker === "string" ? msg.speaker : null,
      video: videoMapOf(msg.video),
      hear: videoMapOf(msg.hear),
      at: typeof msg.at === "number" ? msg.at : Date.now(),
    };
  } catch {
    return null; // not JSON — another message
  }
}
