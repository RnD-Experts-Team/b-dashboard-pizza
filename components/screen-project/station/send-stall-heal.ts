"use client";

/**
 * The station checks its own media is leaving (lib/station-witness/send-stall.ts). Stalled with
 * someone watching:
 *  - it leaves its room once (at most every 2 minutes), and the station session re-joins it
 *    10 s later with a fresh token and fresh media connections;
 *  - the kit is told "not in call" (kit-link.ts) until packets are seen moving again, so the kit's
 *    page-health guard restarts the browser if re-joining does not help (after 5 minutes).
 * Unreadable stats, or a published track the server does not list for the station (seen at Store
 * 20 after a Wi-Fi drop: the page held its tracks, the server had none), count as nothing leaving.
 * Reads only the browser's own WebRTC stats and what the server last told it: no server request.
 */
import { useEffect } from "react";
import { ConnectionState, type Room } from "livekit-client";
import {
  NO_SEND_STATE,
  SEND_CHECK_MS,
  nextSendState,
  packetsSentOf,
  unknownToServer,
  type SendState,
} from "@/lib/station-witness/send-stall";
import { selfHealAllowed } from "@/lib/screen-project/tile-recovery";
import { setKitSendStalled } from "./kit-link";

/** Kept across re-joins (each re-join mounts a new tile). */
let lastHealAt: number | null = null;

function ownPublications(room: Room) {
  return [...room.localParticipant.trackPublications.values()].filter((pub) => pub.track && !pub.isMuted);
}

/** What the server last said about this station's own participant (kept by livekit-client, not public). */
interface ServerView {
  participantInfo?: { tracks?: ReadonlyArray<{ sid?: string }> };
}

/** Track ids the server lists for this page's own participant; null when it has not said yet. */
export function serverTrackSids(room: Room): string[] | null {
  try {
    const tracks = (room.localParticipant as unknown as ServerView).participantInfo?.tracks;
    return tracks ? tracks.map((t) => t.sid ?? "") : null;
  } catch {
    return null;
  }
}

async function packetsSent(room: Room): Promise<number | null> {
  const reports = await Promise.all(
    ownPublications(room).map((pub) => pub.track?.getRTCStatsReport().catch(() => undefined) ?? Promise.resolve(undefined)),
  );
  return packetsSentOf(reports);
}

export function useSendStallHeal(room: Room, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let state: SendState = NO_SEND_STATE;
    let disposed = false;
    const check = async () => {
      const connected = room.state === ConnectionState.Connected;
      const publishing = connected && ownPublications(room).length > 0;
      const watched = room.remoteParticipants.size > 0;
      const packets = publishing && watched ? await packetsSent(room) : null;
      if (disposed) return;
      const unknown = unknownToServer(
        ownPublications(room).map((pub) => pub.trackSid),
        serverTrackSids(room),
      );
      const prev = state;
      const now = Date.now();
      state = nextSendState(prev, { now, connected, publishing, watched, packets, unknownToServer: unknown });
      const moved = prev.packets !== null && state.packets !== null && state.packets > prev.packets;
      // Cleared only by proof (packets moving) or when it cannot be judged for nobody watching;
      // a re-join's fresh start alone does not clear it.
      if (moved || (connected && !watched)) setKitSendStalled(null);
      if (state.stalledSince === null) return;
      setKitSendStalled(state.stalledSince);
      if (!selfHealAllowed(lastHealAt, now)) return;
      lastHealAt = now;
      console.warn("[station] in the call but no media leaving for 30 s (or the server lists none of its tracks): re-joining the room");
      void room.disconnect();
    };
    const timer = setInterval(() => void check(), SEND_CHECK_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [room, enabled]);
}
