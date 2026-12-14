/**
 * The `station-rows` LiveKit data message: the station's witness rows, live, for the manager
 * pages in its room. They are the very rows the station pushes to ScreensPizza
 * (lib/station-witness/recorder.ts liveRows(): its journal, open segments ending at `at`, and the
 * ones delivered in the last 3 minutes), so a manager's live counter can count the time the
 * server has not received yet with the same inputs the server will count it with
 * (lib/screen-usage/station-live.ts, lib/station-witness/file-rows.ts).
 *
 * Sent every LIVE_ROWS_REPEAT_MS and when a manager joins, reliable, to the managers only, in
 * parts of at most LIVE_ROWS_PER_PART rows (a data message is kept well under 15 KB). A
 * receiver applies a send once all its parts have arrived. An older station page sends nothing:
 * the manager page then counts that station only from what the server has.
 */

import { RoomEvent, type Room } from "livekit-client";
import type { WitnessKind, WitnessSegment } from "@/lib/station-witness/recorder";
import { MANAGER_IDENTITY_PREFIX } from "./manager-media";

export const LIVE_ROWS_TYPE = "station-rows";
export const LIVE_ROWS_TOPIC = "station-rows";
export const LIVE_ROWS_VERSION = 1;
/** The station repeats its rows this often: the manager's counter runs this much behind. */
export const LIVE_ROWS_REPEAT_MS = 2_000;
/** Rows per data message: ~150 bytes each, well under LiveKit's 15 KB reliable message. */
export const LIVE_ROWS_PER_PART = 60;

const KINDS: readonly WitnessKind[] = ["online", "manager", "display", "audio", "camera", "mic", "talk", "video", "hear"];
/**
 * A ULID: 26 Crockford base32 characters (no I, L, O, U).
 * Matches "01JF3Y6Z8K9QWERTY0123456AB". Rejects "01JF3Y6Z8K9QWERTY0123456A" (25) and "01JF3Y6Z8K9QWERTY0123456AU".
 * Tester: https://regex101.com/?regex=%5E%5B0-9A-HJKMNP-TV-Z%5D%7B26%7D%24&flags=i
 */
const ULID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
const STATE_MAX = 16;

export interface LiveRowsMsg {
  type: typeof LIVE_ROWS_TYPE;
  v: number;
  /** The station's clock when the rows were taken (ms): open rows end here. */
  at: number;
  /** Which send this part belongs to (the station's `at` of that send). */
  seq: number;
  part: number;
  parts: number;
  rows: WitnessSegment[];
}

/** One send as data messages. */
export function liveRowsParts(rows: WitnessSegment[], at: number): LiveRowsMsg[] {
  const parts = Math.max(1, Math.ceil(rows.length / LIVE_ROWS_PER_PART));
  return Array.from({ length: parts }, (_, part) => ({
    type: LIVE_ROWS_TYPE,
    v: LIVE_ROWS_VERSION,
    at,
    seq: at,
    part,
    parts,
    rows: rows.slice(part * LIVE_ROWS_PER_PART, (part + 1) * LIVE_ROWS_PER_PART),
  }));
}

function rowOf(value: unknown): WitnessSegment | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (typeof r.id !== "string" || !ULID_PATTERN.test(r.id)) return null;
  if (typeof r.kind !== "string" || !KINDS.includes(r.kind as WitnessKind)) return null;
  if (r.state !== null && (typeof r.state !== "string" || r.state.length > STATE_MAX)) return null;
  if (typeof r.started_at !== "string" || typeof r.ended_at !== "string") return null;
  if (Number.isNaN(Date.parse(r.started_at)) || Number.isNaN(Date.parse(r.ended_at))) return null;
  return { id: r.id, kind: r.kind as WitnessKind, state: r.state as WitnessSegment["state"], started_at: r.started_at, ended_at: r.ended_at };
}

/** Reads a data-channel payload; null when it is not a well-formed rows message. */
export function parseLiveRowsMsg(payload: Uint8Array): LiveRowsMsg | null {
  try {
    const msg = JSON.parse(new TextDecoder().decode(payload)) as Record<string, unknown> | null;
    if (!msg || msg.type !== LIVE_ROWS_TYPE) return null;
    const { at, seq, part, parts, rows } = msg;
    if (typeof at !== "number" || typeof seq !== "number" || !Number.isInteger(part) || !Number.isInteger(parts)) return null;
    if ((part as number) < 0 || (part as number) >= (parts as number) || !Array.isArray(rows)) return null;
    return {
      type: LIVE_ROWS_TYPE,
      v: typeof msg.v === "number" ? msg.v : LIVE_ROWS_VERSION,
      at,
      seq,
      part: part as number,
      parts: parts as number,
      rows: rows.map(rowOf).filter((r): r is WitnessSegment => r !== null),
    };
  } catch {
    return null; // not JSON — another message
  }
}

/** publishData is async in livekit-client v2: a failure rejects, it doesn't throw. */
async function publishQuietly(room: Room, data: Uint8Array, managers: string[]): Promise<void> {
  try {
    await room.localParticipant.publishData(data, { reliable: true, topic: LIVE_ROWS_TOPIC, destinationIdentities: managers });
  } catch {
    /* the next send carries the same rows */
  }
}

/**
 * Station side: sends `rows()` to the managers in the room every LIVE_ROWS_REPEAT_MS and when
 * one joins. Returns the cleanup. Never throws into the call.
 */
export function broadcastLiveRows(room: Room, rows: (now: number) => WitnessSegment[]): () => void {
  const send = () => {
    try {
      const managers = [...room.remoteParticipants.values()]
        .map((p) => p.identity)
        .filter((identity) => identity.startsWith(MANAGER_IDENTITY_PREFIX));
      if (managers.length === 0) return;
      const at = Date.now();
      const encoder = new TextEncoder();
      liveRowsParts(rows(at), at).forEach((msg) => {
        void publishQuietly(room, encoder.encode(JSON.stringify(msg)), managers);
      });
    } catch {
      /* never break the call */
    }
  };
  send();
  const timer = setInterval(send, LIVE_ROWS_REPEAT_MS);
  room.on(RoomEvent.ParticipantConnected, send);
  return () => {
    clearInterval(timer);
    room.off(RoomEvent.ParticipantConnected, send);
  };
}
