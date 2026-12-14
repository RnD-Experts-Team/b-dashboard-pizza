/**
 * The stations' witness rows as they arrive live on this manager page (the `station-rows`
 * message, components/screen-project/station/live-rows.ts), by room. A module singleton, no
 * React: the tiles write (use-station-live-rows.ts), the live counter reads
 * (lib/hooks/use-my-screen-usage.ts).
 *
 * Rows are kept by id, each send's copy replacing the one before, never dropped while the shift may
 * still need them, so a row the station has delivered (and stopped sending) is still here
 * until the counter's next read of the server has it. A room is `live` while its tile is
 * connected: only then does it hold the counter back to the station's latest send.
 */

import type { WitnessSegment } from "@/lib/station-witness/recorder";
import type { LiveRowsMsg } from "@/components/screen-project/station/live-rows";

const MS_PER_HOUR = 3_600_000;
/** Rows that ended longer ago than this are no longer kept (a shift is at most 16 h, plus its 4 h gap and a margin). */
const KEEP_HOURS = 26;
const KEEP_MS = KEEP_HOURS * MS_PER_HOUR;
/**
 * Sends arrive every 2 s (LIVE_ROWS_REPEAT_MS); one this much after the previous means the station
 * stopped (froze, slept). Its first sends after that still carry stretches open across the stop:
 * the station cuts them back on its next polls.
 */
const LIVE_GAP_MS = 6_000;
/** After a stop, the counter waits for this many sends before it trusts the station's newest moment. */
const SENDS_AFTER_GAP = 3;
/** A send whose parts have not all arrived within this long is given up. */
const PART_WAIT_MS = 10_000;

export interface StationLiveRoom {
  rows: WitnessSegment[];
  /** The station's clock at its latest complete send (ms): its open rows end there. */
  at: number;
  /** This page's clock when that send arrived (ms). */
  receivedAt: number;
  /** The manager's own user id in that room (from its LiveKit token), null when unknown. */
  userId: string | null;
  /** The tile is connected: the counter waits for this station's next send. */
  live: boolean;
  /**
   * After the station stopped sending for a while: its last send before the stop (station
   * clock, ms). The counter counts no further until a few sends have come since; null otherwise.
   */
  heldAt: number | null;
}

interface RoomState {
  rows: Map<string, WitnessSegment>;
  at: number;
  receivedAt: number;
  userId: string | null;
  live: boolean;
  heldAt: number | null;
  sendsSinceGap: number;
  /** seq → parts received so far. */
  pending: Map<number, { parts: Map<number, WitnessSegment[]>; firstAt: number }>;
}

const rooms = new Map<string, RoomState>();
const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      /* a listener must not break the others */
    }
  });
}

function stateOf(room: string): RoomState {
  let state = rooms.get(room);
  if (!state) {
    state = { rows: new Map(), at: 0, receivedAt: 0, userId: null, live: false, heldAt: null, sendsSinceGap: 0, pending: new Map() };
    rooms.set(room, state);
  }
  return state;
}

/**
 * The room after a complete send: its rows replace the kept copies (the newest copy is the right
 * one: a row closed since ends where it closed, which can be before the end it was sent with
 * while open), rows it no longer carries stay (delivered and final), old ones go.
 */
function applied(state: RoomState, rows: WitnessSegment[], at: number, receivedAt: number): RoomState {
  const next = new Map(state.rows);
  rows.forEach((row) => next.set(row.id, row));
  const fresh = new Map([...next].filter(([, row]) => receivedAt - Date.parse(row.ended_at) <= KEEP_MS));
  const stopped = state.at > 0 && at - state.at > LIVE_GAP_MS;
  const sendsSinceGap = stopped ? 0 : state.sendsSinceGap + 1;
  const heldAt = stopped ? state.at : state.heldAt !== null && sendsSinceGap < SENDS_AFTER_GAP ? state.heldAt : null;
  return { ...state, rows: fresh, at: Math.max(state.at, at), receivedAt, heldAt, sendsSinceGap };
}

export const stationLive = {
  /** One part of a station's send, received now. */
  receive(room: string, msg: LiveRowsMsg, userId: string | null, receivedAt = Date.now()) {
    try {
      const state = stateOf(room);
      state.userId = userId ?? state.userId;
      state.live = true;
      state.pending.forEach((p, seq) => {
        if (receivedAt - p.firstAt > PART_WAIT_MS) state.pending.delete(seq);
      });
      const send = state.pending.get(msg.seq) ?? { parts: new Map(), firstAt: receivedAt };
      send.parts.set(msg.part, msg.rows);
      if (send.parts.size < msg.parts) {
        state.pending.set(msg.seq, send);
        return;
      }
      state.pending.delete(msg.seq);
      // A send older than one already applied (parts can cross) would bring back older copies.
      if (msg.at < state.at) return;
      rooms.set(room, applied(state, [...send.parts.values()].flat(), msg.at, receivedAt));
      notify();
    } catch {
      /* never break the call */
    }
  },

  /** The tile left the room: its rows stay, it no longer holds the counter back. */
  end(room: string) {
    const state = rooms.get(room);
    if (!state?.live) return;
    state.live = false;
    state.pending.clear();
    notify();
  },

  snapshot(): Map<string, StationLiveRoom> {
    return new Map(
      [...rooms].map(([room, s]) => [
        room,
        { rows: [...s.rows.values()], at: s.at, receivedAt: s.receivedAt, userId: s.userId, live: s.live, heldAt: s.heldAt },
      ]),
    );
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
