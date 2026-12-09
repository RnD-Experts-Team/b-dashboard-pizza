"use client";

/**
 * Per manager, what actually ARRIVES at the station (shared contract §5):
 *  - talk   the manager's microphone audio is received at speaking level: the station's
 *           RTCRtpReceiver for that track, `getSynchronizationSources()[0].audioLevel`, every
 *           100 ms (bursts and joining in lib/station-witness/decisions.ts). Screen-share
 *           audio is a different track and never counts.
 *  - video  the manager's camera frames are arriving and being decoded: inbound-rtp
 *           `framesDecoded` grew in the last 2 s, sampled every second.
 * Both are journaled through the witness recorder with state = the manager's user id.
 *
 * Read-only: it never touches a track. Every failure is swallowed.
 */

import { useEffect, useRef, useState } from "react";
import { Track, type RemoteParticipant, type Room } from "livekit-client";
import { witnessRecorder, type WitnessKind } from "@/lib/station-witness/recorder";
import {
  TALK_MIN_LEVEL,
  createTalkTracker,
  createVideoTracker,
  type SegmentEvent,
  type TalkTracker,
  type VideoTracker,
} from "@/lib/station-witness/decisions";

const TALK_SAMPLE_MS = 100;
const VIDEO_SAMPLE_MS = 1_000;

/** A manager's LiveKit identity (the user id is in the token's attributes). */
export const MANAGER_IDENTITY_PREFIX = "supervisor:";
/**
 * A user id as the manager's token carries it: digits only.
 * Matches "42" and "1007". Rejects "", "4a" and "-1".
 * Tester: https://regex101.com/?regex=%5E%5Cd%2B%24
 */
const USER_ID_PATTERN = /^\d+$/;

/** The manager's user id (digits) from their token's `user_id` attribute; null for anyone else. */
export function managerUserIdOf(participant: { identity: string; attributes?: Readonly<Record<string, string>> }): `${number}` | null {
  if (!participant.identity.startsWith(MANAGER_IDENTITY_PREFIX)) return null;
  const id = participant.attributes?.user_id ?? "";
  return USER_ID_PATTERN.test(id) ? (id as `${number}`) : null;
}

interface Lane<T> {
  tracker: T;
  /** The open witness segment (null: none). */
  segmentId: string | null;
}

interface ManagerLanes {
  talk: Lane<TalkTracker>;
  video: Lane<VideoTracker>;
  /** The receiver's last synchronization-source timestamp: an unchanged one is no new audio. */
  lastAudioAt: number | null;
  level: number | null;
  frames: number | null;
}

/** What the debug overlay shows per manager. */
export interface ManagerMediaDebug {
  userId: string;
  level: number | null;
  talking: boolean;
  frames: number | null;
  video: boolean;
}

export interface ManagerMedia {
  /** The page is playing at least one manager's microphone (subscribed, not muted). */
  playing: boolean;
  /** A talk segment is open for at least one manager. */
  talking: boolean;
  /** Live readings for the debug overlay. */
  debug: React.RefObject<ManagerMediaDebug[]>;
}

function managersOf(room: Room): { userId: `${number}`; participant: RemoteParticipant }[] {
  return Array.from(room.remoteParticipants.values()).flatMap((participant) => {
    const userId = managerUserIdOf(participant);
    return userId ? [{ userId, participant }] : [];
  });
}

/** Journals a tracker's events; returns the segment left open (null: none). */
function journal(kind: WitnessKind, userId: `${number}`, openId: string | null, events: SegmentEvent[]): string | null {
  return events.reduce<string | null>((id, event) => {
    if (event.type === "open") return witnessRecorder.open({ kind, state: userId, at: event.at });
    witnessRecorder.close(id, { at: event.at });
    return null;
  }, openId);
}

/** The receiver of the manager's camera or microphone track while the page receives it; null otherwise. */
function receiverOf(participant: RemoteParticipant, source: Track.Source): RTCRtpReceiver | null {
  const pub = participant.getTrackPublication(source);
  if (!pub?.isSubscribed || pub.isMuted || !pub.track) return null;
  return pub.track.receiver ?? null;
}

/** The current audioLevel, and whether it comes from audio that arrived since the last sample. */
function audioLevelOf(receiver: RTCRtpReceiver, lastAt: number | null): { level: number; fresh: boolean; at: number } | null {
  const [source] = receiver.getSynchronizationSources();
  if (!source) return null;
  return { level: source.audioLevel ?? 0, fresh: source.timestamp !== lastAt, at: source.timestamp };
}

async function framesDecodedOf(receiver: RTCRtpReceiver): Promise<number | null> {
  const stats = await receiver.getStats();
  let frames: number | null = null;
  stats.forEach((report: { type?: string; kind?: string; framesDecoded?: number }) => {
    if (report.type === "inbound-rtp" && report.kind === "video" && typeof report.framesDecoded === "number") {
      frames = Math.max(frames ?? 0, report.framesDecoded);
    }
  });
  return frames;
}

export function useManagerMedia(room: Room, enabled: boolean): ManagerMedia {
  const [state, setState] = useState({ playing: false, talking: false });
  const debug = useRef<ManagerMediaDebug[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const lanes = new Map<`${number}`, ManagerLanes>();
    let disposed = false;
    let videoBusy = false;

    const lanesOf = (userId: `${number}`): ManagerLanes => {
      const existing = lanes.get(userId);
      if (existing) return existing;
      const fresh: ManagerLanes = {
        talk: { tracker: createTalkTracker(), segmentId: null },
        video: { tracker: createVideoTracker(), segmentId: null },
        lastAudioAt: null,
        level: null,
        frames: null,
      };
      lanes.set(userId, fresh);
      return fresh;
    };

    const endManager = (userId: `${number}`, m: ManagerLanes) => {
      m.talk.segmentId = journal("talk", userId, m.talk.segmentId, m.talk.tracker.end());
      m.video.segmentId = journal("video", userId, m.video.segmentId, m.video.tracker.end());
    };

    const publish = () => {
      debug.current = Array.from(lanes.entries(), ([userId, m]) => ({
        userId,
        level: m.level,
        talking: m.talk.tracker.isOpen(),
        frames: m.frames,
        video: m.video.tracker.isOpen(),
      }));
    };

    const talkTick = () => {
      try {
        const now = Date.now();
        const present = managersOf(room);
        let playing = false;
        present.forEach(({ userId, participant }) => {
          const m = lanesOf(userId);
          const receiver = receiverOf(participant, Track.Source.Microphone);
          const reading = receiver ? audioLevelOf(receiver, m.lastAudioAt) : null;
          playing ||= receiver !== null;
          m.lastAudioAt = reading?.at ?? null;
          m.level = reading?.level ?? null;
          const speaking = reading !== null && reading.fresh && reading.level >= TALK_MIN_LEVEL;
          m.talk.segmentId = journal("talk", userId, m.talk.segmentId, m.talk.tracker.sample(now, speaking));
        });
        // A manager who left: whatever was open ends where it was last proven.
        const here = new Set(present.map((p) => p.userId));
        Array.from(lanes.entries())
          .filter(([userId]) => !here.has(userId))
          .forEach(([userId, m]) => {
            endManager(userId, m);
            lanes.delete(userId);
          });
        const talking = Array.from(lanes.values()).some((m) => m.talk.tracker.isOpen());
        setState((prev) => (prev.playing === playing && prev.talking === talking ? prev : { playing, talking }));
        publish();
      } catch {
        /* never break the call */
      }
    };

    const videoTick = async () => {
      if (videoBusy) return;
      videoBusy = true;
      try {
        const readings = await Promise.all(
          managersOf(room).map(async ({ userId, participant }) => {
            const receiver = receiverOf(participant, Track.Source.Camera);
            const frames = receiver ? await framesDecodedOf(receiver).catch(() => null) : null;
            return { userId, frames };
          }),
        );
        if (disposed) return;
        const now = Date.now();
        readings.forEach(({ userId, frames }) => {
          const m = lanesOf(userId);
          m.frames = frames;
          m.video.segmentId = journal("video", userId, m.video.segmentId, m.video.tracker.sample(now, frames));
        });
        publish();
      } catch {
        /* never break the call */
      } finally {
        videoBusy = false;
      }
    };

    const talkTimer = setInterval(talkTick, TALK_SAMPLE_MS);
    const videoTimer = setInterval(() => void videoTick(), VIDEO_SAMPLE_MS);

    return () => {
      disposed = true;
      clearInterval(talkTimer);
      clearInterval(videoTimer);
      lanes.forEach((m, userId) => endManager(userId, m));
      lanes.clear();
      debug.current = [];
      setState({ playing: false, talking: false });
    };
  }, [room, enabled]);

  return { ...state, debug };
}
