"use client";

/**
 * A manager's tile checks that its own camera is leaving the browser, and republishes it when it
 * provably is not (lib/screen-project/camera-heal.ts): nothing published though the camera is on,
 * a track the server does not list, or no video packets leaving for 30 s with the station in the
 * room. Reads only the browser's own WebRTC stats and what the server last told it.
 *
 * Not for a slow link (packets still leave), not on the station's side (it has its own check,
 * station/send-stall-heal.ts), and never while the camera is meant to be off.
 */
import { useEffect } from "react";
import { ConnectionState, Track, type Room } from "livekit-client";
import { NO_SEND_STATE, SEND_CHECK_MS, nextSendState, packetsSentOf, unknownToServer, type SendState } from "@/lib/station-witness/send-stall";
import { NO_CAMERA_HEAL, afterCameraHeal, afterCameraSending, cameraHealAllowed, type CameraHealState } from "@/lib/screen-project/camera-heal";
import { serverTrackSids } from "./station/send-stall-heal";

/** The camera's packets sent so far; null: nothing published, muted, or no sender to read. */
async function cameraPackets(room: Room): Promise<number | null> {
  const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
  if (!pub?.track || pub.isMuted) return null;
  try {
    return packetsSentOf([await pub.track.getRTCStatsReport()]);
  } catch {
    return null;
  }
}

/** Off, then on: a fresh capture and a fresh publication. */
async function republishCamera(room: Room): Promise<void> {
  try {
    await room.localParticipant.setCameraEnabled(false);
    await room.localParticipant.setCameraEnabled(true);
  } catch {
    /* the next check tries again, within its ration */
  }
}

/** @param wanted this tile is a manager's, connected, and its camera is meant to be on */
export function useCameraSendHeal(room: Room, wanted: boolean) {
  useEffect(() => {
    if (!wanted) return;
    let state: SendState = NO_SEND_STATE;
    let heal: CameraHealState = NO_CAMERA_HEAL;
    let disposed = false;
    let busy = false;
    const check = async () => {
      if (busy) return;
      const connected = room.state === ConnectionState.Connected;
      const watched = room.remoteParticipants.size > 0;
      const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      const packets = connected && watched ? await cameraPackets(room) : null;
      if (disposed) return;
      // Nothing published while the camera is wanted is "not listed" too.
      const unknown = !pub || unknownToServer([pub.trackSid], serverTrackSids(room));
      const prev = state;
      const now = Date.now();
      state = nextSendState(prev, { now, connected, publishing: true, watched, packets, unknownToServer: unknown });
      if (prev.packets !== null && state.packets !== null && state.packets > prev.packets) heal = afterCameraSending(heal);
      if (state.stalledSince === null || !cameraHealAllowed(heal, now)) return;
      heal = afterCameraHeal(heal, now);
      state = NO_SEND_STATE;
      console.warn("[screens] the camera is on but not leaving this browser: republishing it");
      busy = true;
      await republishCamera(room);
      busy = false;
    };
    const timer = setInterval(() => void check(), SEND_CHECK_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [room, wanted]);
}
