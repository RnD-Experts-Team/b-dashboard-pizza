/**
 * Watches the manager's own mic for suspected playback (playback.ts) and reports each flag to
 * ScreensPizza with a short clip of the mic, for HQ to review in the monitoring report.
 *
 * One watcher per page, whatever the number of tiles: every tile with the mic on attaches, the
 * first one attached is watched (it is the same microphone in every room), and when it leaves
 * the next one takes over.
 *
 *  - The level is read every 100 ms from a Web Audio analyser on the mic's track; nothing is
 *    recorded while there is no flag.
 *  - When a flag is raised: PLAYBACK_CLIP_MS of the mic are recorded (MediaRecorder, Opus) and
 *    sent with the flag; at most PLAYBACK_CLIPS_PER_HOUR clips, later flags go without one.
 *  - When the flag clears (or the mic goes off) the flag is sent again with its end.
 *
 * A flag changes no counted time. Every failure is swallowed: this can never break the call.
 * An older ScreensPizza without the endpoint answers 404: the watcher then stops reporting.
 */

import { screenUsageService } from "@/lib/api/services/screen-usage.service";
import { NO_PLAYBACK, PLAYBACK_FRAME_MS, nextPlayback, rmsOf, sharesOf, type PlaybackState } from "./playback";
import { usageRecorder } from "./recorder";

/** How much of the mic is saved with a flag. */
export const PLAYBACK_CLIP_MS = 10_000;
/** Clips saved per hour on this page, at most. */
export const PLAYBACK_CLIPS_PER_HOUR = 6;
const HOUR_MS = 3_600_000;
const CLIP_BITS_PER_SECOND = 32_000;
const CLIP_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
const ANALYSER_FFT_SIZE = 2048;
const PERMILLE = 1000;
const RETRY_AFTER_MS = 30_000;
const NOT_FOUND = 404;
const SERVER_ERROR = 500;

export interface PlaybackAttachment {
  track: MediaStreamTrack;
  storeId: string;
  /** The station's room; null for Talk to All. */
  room: string | null;
  /** LiveKit counts the person as speaking right now. */
  speaking: () => boolean;
}

interface OpenFlag {
  id: string;
  since: number;
  quietPermille: number;
  storeId: string;
  room: string | null;
}

interface Running {
  key: string;
  track: MediaStreamTrack;
  stop: () => void;
}

const attached = new Map<string, PlaybackAttachment>();
let running: Running | null = null;
/** The server does not know the endpoint (an older ScreensPizza): nothing more is sent from this page. */
let unsupported = false;
let clipTimes: number[] = [];

/** Awaits a promise whose failure does not matter. */
async function quietly(promise: Promise<unknown> | undefined): Promise<void> {
  try {
    await promise;
  } catch {
    /* ignored */
  }
}

/** The flag with its clip, once the clip is recorded (or could not be). */
async function sendWithClip(flag: OpenFlag, track: MediaStreamTrack): Promise<void> {
  const clip = await recordClip(track);
  await send(flag, Date.now(), clip ?? undefined);
}

/** Sends one flag; a failure worth retrying is tried once more, later. */
async function send(flag: OpenFlag, endedAt: number, clip?: Blob, retried = false): Promise<void> {
  if (unsupported) return;
  const now = Date.now();
  try {
    const status = await screenUsageService.reportPlayback(
      flag.storeId,
      {
        id: flag.id,
        room: flag.room,
        started_at: new Date(flag.since).toISOString(),
        ended_at: new Date(endedAt).toISOString(),
        quiet_permille: flag.quietPermille,
        sent_at: new Date(now).toISOString(),
        clock_offset_ms: usageRecorder.clockOffsetMs(now),
      },
      clip,
    );
    if (status === NOT_FOUND) unsupported = true;
    if (status < SERVER_ERROR) return;
  } catch {
    /* network: retried below */
  }
  if (!retried) setTimeout(() => void send(flag, endedAt, clip, true), RETRY_AFTER_MS);
}

/** Records PLAYBACK_CLIP_MS of the track; null when it cannot (no MediaRecorder, a dead track, the hourly cap). */
function recordClip(track: MediaStreamTrack): Promise<Blob | null> {
  const now = Date.now();
  clipTimes = clipTimes.filter((at) => now - at < HOUR_MS);
  if (clipTimes.length >= PLAYBACK_CLIPS_PER_HOUR || typeof MediaRecorder === "undefined") return Promise.resolve(null);
  const mimeType = CLIP_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  if (!mimeType) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(new MediaStream([track]), { mimeType, audioBitsPerSecond: CLIP_BITS_PER_SECOND });
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = () => resolve(null);
      recorder.onstop = () => resolve(chunks.length > 0 ? new Blob(chunks, { type: mimeType.split(";")[0] }) : null);
      recorder.start();
      clipTimes.push(now);
      setTimeout(() => {
        try {
          if (recorder.state !== "inactive") recorder.stop();
        } catch {
          resolve(null);
        }
      }, PLAYBACK_CLIP_MS);
    } catch {
      resolve(null);
    }
  });
}

function start(key: string, target: PlaybackAttachment): Running {
  let state: PlaybackState = NO_PLAYBACK;
  let flag: OpenFlag | null = null;
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  const samples = new Float32Array(ANALYSER_FFT_SIZE);

  try {
    audioCtx = new AudioContext();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = ANALYSER_FFT_SIZE;
    audioCtx.createMediaStreamSource(new MediaStream([target.track])).connect(analyser);
    void quietly(audioCtx.resume());
  } catch {
    analyser = null;
  }

  const raise = (since: number, quietShare: number) => {
    const raised: OpenFlag = {
      id: usageRecorder.newId(since),
      since,
      quietPermille: Math.round(quietShare * PERMILLE),
      storeId: target.storeId,
      room: target.room,
    };
    flag = raised;
    void sendWithClip(raised, target.track);
  };
  const clear = () => {
    if (!flag) return;
    void send(flag, Date.now());
    flag = null;
  };

  const timer = setInterval(() => {
    try {
      // A suspended context reads silence: no frame rather than a false gap (the look starts over).
      if (!analyser || audioCtx?.state !== "running" || target.track.readyState !== "live") return;
      analyser.getFloatTimeDomainData(samples);
      const was = state.flaggedSince;
      state = nextPlayback(state, { now: Date.now(), rms: rmsOf(samples), speaking: target.speaking() });
      if (was === null && state.flaggedSince !== null) raise(state.flaggedSince, sharesOf(state.frames).quiet);
      else if (was !== null && state.flaggedSince === null) clear();
    } catch {
      /* never break the call */
    }
  }, PLAYBACK_FRAME_MS);

  return {
    key,
    track: target.track,
    stop: () => {
      clearInterval(timer);
      clear();
      void quietly(audioCtx?.close());
    },
  };
}

/** Watches the first attachment; a change of who that is (or of its track) restarts the watch. */
function sync(): void {
  const next = attached.entries().next().value as [string, PlaybackAttachment] | undefined;
  if (running && next && running.key === next[0] && running.track === next[1].track) return;
  running?.stop();
  running = next && !unsupported ? start(next[0], next[1]) : null;
}

export const playbackWatch = {
  /** A tile whose mic is on. Returns the detach. */
  attach(key: string, attachment: PlaybackAttachment): () => void {
    attached.set(key, attachment);
    sync();
    return () => {
      if (attached.get(key) === attachment) attached.delete(key);
      sync();
    };
  },
};
