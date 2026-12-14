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
 *  - hear   the manager's microphone audio ARRIVES, whatever its level: the track is
 *           subscribed and unmuted, and between two 100 ms polls inbound-rtp packetsReceived
 *           grew AND real decoded samples (totalSamplesReceived - concealedSamples) grew
 *           (decisions.ts audioArriving: concealment alone keeps totalSamplesReceived growing
 *           after packets stop; a missing counter = not arriving). Closes 1 s after it stops,
 *           back-dated to the last poll that grew, or at the last proof before a gap of more
 *           than 2 s between polls (decisions.ts createHearTracker). Talking itself is the manager's own speaking
 *           detection (`speak`); `talk` is still sent for older servers. Also told to the managers
 *           (the witness message's optional `hear` map) once the station has received a manager's
 *           unmuted microphone for longer than HEAR_WINDOW_MS; a muted or unpublished mic drops them
 *           from the map.
 * All three are journaled through the witness recorder with state = the manager's user id.
 * A getStats() that never settles is given up on after STATS_TIMEOUT_MS, so it cannot stall
 * the polls; when the page goes away, open stretches end at their last evidence, not at the
 * unload.
 *
 * Read-only: it never touches a track. Every failure is swallowed.
 */

import { useEffect, useRef, useState } from "react";
import { Track, type RemoteParticipant, type Room } from "livekit-client";
import { witnessRecorder, type WitnessKind } from "@/lib/station-witness/recorder";
import {
  audioArriving,
  audioLevelBetween,
  createHearTracker,
  createTalkTracker,
  createVideoTracker,
  isSpeaking,
  settleWithin,
  STATS_TIMEOUT_MS,
  TALK_SAMPLE_MS,
  VIDEO_WINDOW_MS,
  type AudioCounters,
  type HearTracker,
  type SegmentEvent,
  type TalkTracker,
  type VideoTracker,
} from "@/lib/station-witness/decisions";

const VIDEO_SAMPLE_MS = 1_000;
/** A manager's microphone has been received this long before the `hear` map tells whether it arrives. */
const HEAR_WINDOW_MS = 2_000;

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
  hear: Lane<HearTracker>;
  /** The receiver's last inbound-rtp audio counters (null: none yet, or the track changed). */
  lastAudio: AudioCounters | null;
  /** The receiver they belong to: a new track starts its counters over. */
  lastReceiver: RTCRtpReceiver | null;
  level: number | null;
  frames: number | null;
  /** The first video sample of this manager: before VIDEO_WINDOW_MS has passed, receiving is not known yet. */
  videoSince: number | null;
  /** Since when the manager's unmuted microphone was first received (null: mic muted, unpublished, or never received). */
  hearSince: number | null;
}

/** What the debug overlay shows per manager. */
export interface ManagerMediaDebug {
  userId: string;
  level: number | null;
  talking: boolean;
  /** A hear stretch is open: the manager's audio arrives. */
  hearing: boolean;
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
  /** Per manager user id: the station receives their microphone audio. Only managers with an unmuted mic received long enough to tell. */
  hear: Record<string, boolean>;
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

/** The manager's microphone is published and not muted (whether or not the page receives it). */
function micLive(participant: RemoteParticipant): boolean {
  const pub = participant.getTrackPublication(Track.Source.Microphone);
  return !!pub && !pub.isMuted;
}

/** The receiver's stats; null when they did not come within STATS_TIMEOUT_MS. */
function statsOf(receiver: RTCRtpReceiver): Promise<RTCStatsReport | null> {
  return settleWithin<RTCStatsReport | null>(receiver.getStats(), STATS_TIMEOUT_MS, null);
}

/** The receiver's cumulative inbound-rtp audio counters; null when the stats don't carry them. */
async function audioCountersOf(receiver: RTCRtpReceiver): Promise<AudioCounters | null> {
  const stats = await statsOf(receiver);
  if (!stats) return null;
  let counters: AudioCounters | null = null;
  stats.forEach(
    (report: {
      type?: string;
      kind?: string;
      totalAudioEnergy?: number;
      totalSamplesDuration?: number;
      totalSamplesReceived?: number;
      packetsReceived?: number;
      concealedSamples?: number;
    }) => {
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
          // Absent on a browser without them: then the audio is never taken as arriving (hear).
          ...(typeof report.packetsReceived === "number" ? { packetsReceived: report.packetsReceived } : {}),
          ...(typeof report.concealedSamples === "number" ? { concealedSamples: report.concealedSamples } : {}),
        };
      }
    },
  );
  return counters;
}

async function framesDecodedOf(receiver: RTCRtpReceiver): Promise<number | null> {
  const stats = await statsOf(receiver);
  if (!stats) return null;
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
  const [hear, setHear] = useState<Record<string, boolean>>({});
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
        hear: { tracker: createHearTracker(), segmentId: null },
        lastAudio: null,
        lastReceiver: null,
        level: null,
        frames: null,
        videoSince: null,
        hearSince: null,
      };
      lanes.set(userId, fresh);
      return fresh;
    };

    const endManager = (userId: `${number}`, m: ManagerLanes) => {
      m.talk.segmentId = journal("talk", userId, m.talk.segmentId, m.talk.tracker.end());
      m.video.segmentId = journal("video", userId, m.video.segmentId, m.video.tracker.end());
      m.hear.segmentId = journal("hear", userId, m.hear.segmentId, m.hear.tracker.end());
    };
    // The page goes away: each stretch ends at its last evidence before the recorder ends the rest now.
    const offPageHide = witnessRecorder.onPageHide(() => lanes.forEach((m, userId) => endManager(userId, m)));

    const publish = () => {
      debug.current = Array.from(lanes.entries(), ([userId, m]) => ({
        userId,
        level: m.level,
        talking: m.talk.tracker.isOpen(),
        hearing: m.hear.tracker.isOpen(),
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
            return { userId, receiver, counters, live: micLive(participant) };
          }),
        );
        if (disposed) return;
        const now = Date.now();
        let playing = false;
        readings.forEach(({ userId, receiver, counters, live }) => {
          const m = lanesOf(userId);
          // The `hear` window starts at the first received unmuted mic; muting (or unpublishing) starts it over.
          if (!live) m.hearSince = null;
          else if (receiver !== null) m.hearSince ??= now;
          playing ||= receiver !== null;
          const prev = receiver !== null && receiver === m.lastReceiver ? m.lastAudio : null;
          const reading = audioLevelBetween(prev, counters);
          m.lastAudio = counters;
          m.lastReceiver = receiver;
          m.level = reading.level;
          m.talk.segmentId = journal("talk", userId, m.talk.segmentId, m.talk.tracker.sample(now, isSpeaking(reading)));
          // Not received at all (unsubscribed, muted, no stats) vs. received: did packets and real samples arrive?
          const advanced = receiver === null || counters === null ? null : audioArriving(prev, counters);
          m.hear.segmentId = journal("hear", userId, m.hear.segmentId, m.hear.tracker.sample(now, advanced));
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
        const heard = Array.from(lanes.entries()).filter(([, m]) => m.hearSince !== null && now - m.hearSince > HEAR_WINDOW_MS);
        const nextHear = Object.fromEntries(heard.map(([userId, m]) => [userId, m.hear.tracker.isOpen()]));
        setHear((prev) => (sameVideo(prev, nextHear) ? prev : nextHear));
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
      offPageHide();
      clearInterval(talkTimer);
      clearInterval(videoTimer);
      lanes.forEach((m, userId) => endManager(userId, m));
      lanes.clear();
      debug.current = [];
      setState({ playing: false, talking: false });
      setVideo({});
      setHear({});
    };
  }, [room, enabled]);

  return { ...state, video, hear, debug };
}

function sameVideo(a: Record<string, boolean>, b: Record<string, boolean>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}
