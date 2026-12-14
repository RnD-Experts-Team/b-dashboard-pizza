"use client";

/**
 * Manager side of the `station-rows` message (live-rows.ts): hands every part the station
 * sends to the live counter's store (lib/screen-usage/station-live.ts), under this tile's
 * room. When the tile leaves the room the station no longer holds the counter back.
 */

import { useEffect } from "react";
import { useRoomContext } from "@livekit/components-react";
import { RoomEvent, type Room } from "livekit-client";
import { stationLive } from "@/lib/screen-usage/station-live";
import { parseLiveRowsMsg } from "./live-rows";

/** The user id this page's token carries (digits), as the station reads it (manager-media.ts). */
function ownUserId(room: Room): string | null {
  const id = room.localParticipant.attributes?.user_id ?? "";
  return [...id].length > 0 && [...id].every((ch) => ch >= "0" && ch <= "9") ? id : null;
}

export function useStationLiveRows(room: Room, roomName: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onData = (payload: Uint8Array, participant?: { identity: string }) => {
      // Only the station itself speaks for the station.
      if (!participant?.identity.startsWith("station:")) return;
      const msg = parseLiveRowsMsg(payload);
      if (msg) stationLive.receive(roomName, msg, ownUserId(room));
    };
    const onLeft = () => stationLive.end(roomName);
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.Disconnected, onLeft);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.Disconnected, onLeft);
      stationLive.end(roomName);
    };
  }, [room, roomName, enabled]);
}

/** Inside a LiveKitRoom: feeds that room's station rows to the counter. Renders nothing. */
export function StationLiveRowsReceiver({ roomName }: { roomName: string }) {
  const room = useRoomContext();
  useStationLiveRows(room, roomName, true);
  return null;
}
