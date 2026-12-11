"use client";

/**
 * Per manager, what actually ARRIVES at the station (shared contract §5):
 *  - talk   the manager's microphone audio is received at speaking level: the station's
 *           RTCRtpReceiver for that track, inbound-rtp audio stats every 100 ms, level =
 *           sqrt(Δ totalAudioEnergy / Δ totalSamplesDuration), fresh while
 *           totalSamplesReceived grows (LiveKit does not forward the ssrc-audio-level
 *           extension, so getSynchronizationSources() has no audioLevel at the station).
 *           A sample is voiced at TALK_MIN_LEVEL; 3 voiced of the last 5 open a stretch,
 *           1.5 s without a voiced sample closes it (lib/station-witness/decisions.ts). Screen-share audio is a
 *           different track and never counts.
 *  - video  the manager's camera frames are arriving and being decoded: inbound-rtp
 *           `framesDecoded` grew in the last 2 s, sampled every second. Also told to the
 *           managers (the witness message's `video` map, contract 2 §E) once the station
 *           has watched a manager for longer than that window.
 * Both are journaled through the witness recorder with state = the manager's user id.
 *
 * Read-only: it never touches a track. Every failure is swallowed.
 */

import { useEffect, useRef, useState } from "react";
import { Track, type RemoteParticipant, type Room } from "livekit-client";
import { witnessRecorder, type WitnessKind } from "@/lib/station-witness/recorder";
import {
  audioLevelBetween,
  createTalkTracker,
  createVideoTracker,
  isSpeaking,
  TALK_SAMPLE_MS,
  VIDEO_WINDOW_MS,
  type AudioCounters,
  type SegmentEvent,
  type TalkTracker,
  type VideoTracker,
} from "@/lib/station-witness/decisions";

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
  /** The receiver's last inbound-rtp audio counters (null: none yet, or the track changed). */
  lastAudio: AudioCounters | null;
  /** The receiver they belong to: a new track starts its counters over. */
  lastReceiver: RTCRtpReceiver | null;
  level: number | null;
  frames: number | null;
  /** The first video sample of this manager: before VIDEO_WINDOW_MS has passed, receiving is not known yet. */
  videoSince: number | null;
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
  /** Per manager user id: the station receives their video. Only managers watched long enough to tell. */
  video: Record<string, boolean>;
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

/** The receiver's cumulative inbound-rtp audio counters; null when the stats don't carry them. */
async function audioCountersOf(receiver: RTCRtpReceiver): Promise<AudioCounters | null> {
  const stats = await receiver.getStats();
  let counters: AudioCounters | null = null;
  stats.forEach(
    (report: { type?: string; kind?: string; totalAudioEnergy?: number; totalSamplesDuration?: number; totalSamplesReceived?: number }) => {
      if (
        report.type === "inbound-rtp" &&
        report.kind === "audio" &&
        typeof report.totalAudioEnergy === "number" &&
        typeof report.totalSamplesDuration === "number" &&
        typeof report.totalSamplesReceived === "number"
      ) {
        counters = {
          totalAudioEnergy: report.totalAudioEnergy,
          totalSamplesDuration: report.totalSamplesDuration,
          totalSamplesReceived: report.totalSamplesReceived,
        };
      }
    },
  );
  return counters;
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
  const [video, setVideo] = useState<Record<string, boolean>>({});
  const debug = useRef<ManagerMediaDebug[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const lanes = new Map<`${number}`, ManagerLanes>();
    let disposed = false;
    let videoBusy = false;
    let talkBusy = false;

    const lanesOf = (userId: `${number}`): ManagerLanes => {
      const existing = lanes.get(userId);
      if (existing) return existing;
      const fresh: ManagerLanes = {
        talk: { tracker: createTalkTracker(), segmentId: null },
        video: { tracker: createVideoTracker(), segmentId: null },
        lastAudio: null,
        lastReceiver: null,
        level: null,
        frames: null,
        videoSince: null,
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

    const talkTick = async () => {
      if (talkBusy) return;
      talkBusy = true;
      try {
        const present = managersOf(room);
        const readings = await Promise.all(
          present.map(async ({ userId, participant }) => {
            const receiver = receiverOf(participant, Track.Source.Microphone);
            const counters = receiver ? await audioCountersOf(receiver).catch(() => null) : null;
            return { userId, receiver, counters };
          }),
        );
        if (disposed) return;
        const now = Date.now();
        let playing = false;
        readings.forEach(({ userId, receiver, counters }) => {
          const m = lanesOf(userId);
          playing ||= receiver !== null;
          const prev = receiver !== null && receiver === m.lastReceiver ? m.lastAudio : null;
          const reading = audioLevelBetween(prev, counters);
          m.lastAudio = counters;
          m.lastReceiver = receiver;
          m.level = reading.level;
          m.talk.segmentId = journal("talk", userId, m.talk.segmentId, m.talk.tracker.sample(now, isSpeaking(reading)));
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
      } finally {
        talkBusy = false;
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
          // The window starts at the first subscribed camera: a camera turned on after joining never flashes "not arriving".
          if (frames !== null) m.videoSince ??= now;
          m.video.segmentId = journal("video", userId, m.video.segmentId, m.video.tracker.sample(now, frames));
        });
        const known = Array.from(lanes.entries()).filter(([, m]) => m.videoSince !== null && now - m.videoSince > VIDEO_WINDOW_MS);
        const next = Object.fromEntries(known.map(([userId, m]) => [userId, m.video.tracker.isOpen()]));
        setVideo((prev) => (sameVideo(prev, next) ? prev : next));
        publish();
      } catch {
        /* never break the call */
      } finally {
        videoBusy = false;
      }
    };

    const talkTimer = setInterval(() => void talkTick(), TALK_SAMPLE_MS);
    const videoTimer = setInterval(() => void videoTick(), VIDEO_SAMPLE_MS);

    return () => {
      disposed = true;
      clearInterval(talkTimer);
      clearInterval(videoTimer);
      lanes.forEach((m, userId) => endManager(userId, m));
      lanes.clear();
      debug.current = [];
      setState({ playing: false, talking: false });
      setVideo({});
    };
  }, [room, enabled]);

  return { ...state, video, debug };
}

function sameVideo(a: Record<string, boolean>, b: Record<string, boolean>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}
