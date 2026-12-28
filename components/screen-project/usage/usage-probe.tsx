"use client";

/**
 * Records how the manager uses one station tile (see lib/screen-usage).
 *
 * Rendered inside the tile's <LiveKitRoom>. It only READS the room and the
 * manager's own tracks — it never enables, mutes or publishes anything — and
 * every failure is swallowed, so it cannot affect the call.
 *
 * Segments per tile:
 *  - session   connected to the station room (ends with the disconnect reason)
 *  - main      the station is in the big main tile (PiP: always)
 *  - camera    the manager's camera is on: visible (a face is there) | no_face | covered | unverified
 *              (brightness check + on-device MediaPipe face detection, see lib/screen-usage/face-detector.ts)
 *  - mic       the manager's mic is on: open | dead (no signal at all); exact talking time
 *  - talk_all  same as mic, but while "Talk to All" is held — recorded by the main tile only
 *  - speak     the manager is speaking (LiveKit's own speaking detection for the local
 *              participant) while this tile publishes the mic, unmuted, into its room. One per
 *              room: Talk to All publishes into every room, so every tile records its own.
 *              This is TALKING; the station only confirms the audio arrives (`hear`).
 *              Talking (speak, and the mic's talking time) stops the moment the room leaves
 *              Connected (Reconnecting too), and restarts only on a fresh speaking-start event
 *              after it is back (lib/screen-usage/talk-link.ts).
 * Anti-cheat flags (docs/SCREEN-PROJECT.md §17) — they never change present or talking time:
 *  - tab       hidden: the browser tab is hidden while the tile is connected
 *  - device    virtual: the camera's name looks like a virtual camera
 *  - liveness  static: a face is detected but has not moved at all for 3 minutes (a photo)
 *
 * PRESENT IS FAIL-CLOSED. Only a face the detector actually found in a LIVE, FRESH frame
 * counts (lib/screen-usage/frame-fresh.ts: an ended or muted track, or a frame that stopped
 * advancing, is "can't tell"). A camera segment opens `unverified` and becomes `visible`
 * after 2 face readings in a row. When the detector can't load or run, or the camera gives
 * no fresh picture, an uncovered camera is `unverified`, which is never present.
 *
 * Every state change is recorded at the moment it actually began: a camera or
 * mic state confirmed after a few samples is back-dated to the first sample
 * that showed it. Talking time comes from LiveKit's speaking start/stop events,
 * not from sampling (background tabs throttle timers to once a minute).
 *
 * FACE HOLD (lib/screen-usage/face-hold.ts): after the last detected face the camera
 * stays `visible` for up to 10 s; if no face comes back (or the frames can't be read for
 * the 10 s grace) the segment is cut at the last face + 10 s. Covered and camera off end
 * it at once.
 *
 * SLEEP / FROZEN PAGE (lib/screen-usage/page-gap.ts): the recorder's watchdog ends every
 * open segment at the last moment the page was alive and reopens the camera `unverified`;
 * this probe then forgets every face and speaking state it had seen before the gap. A
 * disconnect is closed at that same last-alive moment, not at the wake.
 *
 * TRACK RESTARTS: LiveKit's restartTrack() swaps the MediaStreamTrack and only emits
 * TrackEvent.Restarted (useLocalParticipant does not re-render), so the probe re-reads the
 * track on Restarted / Muted / Unmuted / Ended rather than sampling a dead one.
 */

import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { useConnectionState, useLocalParticipant, useRoomContext } from "@livekit/components-react";
import { ConnectionState, DisconnectReason, ParticipantEvent, RoomEvent, TrackEvent, type Track } from "livekit-client";
import { usageDebug, usageRecorder, type LivenessDiagnostics } from "@/lib/screen-usage/recorder";
import { playbackWatch } from "@/lib/screen-usage/playback-watch";
import {
  FACE_MIN_CONFIDENCE,
  detectFace,
  faceDetectorNow,
  type FaceBox,
  type FaceDetectorStatus,
  type FaceReading,
} from "@/lib/screen-usage/face-detector";
import { CAMERA_FLIP_SAMPLES, CANT_TELL_GRACE_MS, faceHoldStep } from "@/lib/screen-usage/face-hold";
import { frameAdvanced, isFrameFresh, type FrameMark } from "@/lib/screen-usage/frame-fresh";
import { SPEAK_KIND, type RecordedUsageKind } from "@/lib/screen-usage/recorded-kind";
import {
  canCarrySpeaking,
  disconnectCutAt,
  initialLink,
  linkAfterGap,
  linkStep,
  speakingEvent,
  type TalkLink,
} from "@/lib/screen-usage/talk-link";
import type { UsageKind, UsageState, UsageSurface } from "@/lib/screen-usage/types";

export interface UsageProbeProps {
  storeId: string;
  room: string;
  surface: UsageSurface;
  isMain: boolean;
  /** "Talk to All" is being held (mic is published into every room). */
  talkAll?: boolean;
}

/**
 * Virtual cameras (software that feeds a video or a picture instead of a real lens),
 * recognised by the camera's device name, case-insensitive. A match only FLAGS the time
 * (`device` / `virtual` segment); it changes no other number.
 */
/** Matched anywhere in the name: "OBS Virtual Camera", "ManyCam Virtual Webcam", "Iriun Webcam". */
const VIRTUAL_CAMERA_NAMES = [
  "virtual", "manycam", "snap camera", "snapcamera", "xsplit", "droidcam", "iriun", "epoccam", "vmix", "mmhmm",
  "splitcam", "sparkocam", "e2esoft", "chromacam", "altercam", "webcamoid", "camtwist", "youcam", "ivcam", "newtek",
  "v4l2loopback", "dummy video", "streamlabs", "nvidia broadcast", "avatarify", "deepfacelive",
];
/** Short names, matched as whole words only: "OBS Camera" and "NDI Webcam" match, "Jobs Cam" does not. */
const VIRTUAL_CAMERA_WORDS = ["obs", "ndi", "camo", "vcam"];
// Splits a device name into words: "OBS-Camera (v2)" -> "obs", "camera", "v2".
// https://regex101.com/?regex=%5B%5Ea-z0-9%5D%2B&flags=g&testString=obs-camera%20(v2)
const NOT_A_WORD = /[^a-z0-9]+/;

export function isVirtualCameraLabel(label: string): boolean {
  const name = label.toLowerCase();
  if (!name) return false;
  const words = name.split(NOT_A_WORD);
  return VIRTUAL_CAMERA_NAMES.some((n) => name.includes(n)) || VIRTUAL_CAMERA_WORDS.some((w) => words.includes(w));
}

/**
 * Covered camera = very dark, or a flat image (a finger, tape, a shutter). Sampled every
 * second (contract §6). Only the tiles whose camera is on sample, and the face detector's
 * answer is shared by every tile using the same camera device (face-detector.ts), so more
 * tiles do not mean more detections.
 */
const CAMERA_SAMPLE_MS = 1_000;
const COVERED_MEAN_LUMA = 20;
const COVERED_LUMA_STDDEV = 3;
// CAMERA_FLIP_SAMPLES (2 readings in a row) and CANT_TELL_GRACE_MS (10 s without a verdict ->
// unverified) are the present timings, kept with the face hold in lib/screen-usage/face-hold.ts.
/** The size of the frame the brightness check reads. */
const SAMPLE_WIDTH = 32;
const SAMPLE_HEIGHT = 18;
/** HTMLMediaElement.HAVE_CURRENT_DATA: the video has a frame to read. */
const HAVE_CURRENT_DATA = 2;

/**
 * Static face (a photo held to the camera, a frozen picture): over LIVENESS_WINDOW_MS of
 * samples the detected face's box centre moved less than LIVENESS_MAX_CENTRE_MOVE of the
 * frame width on both axes AND its width and height changed less than
 * LIVENESS_MAX_SIZE_CHANGE of the frame width. A living person breathes and shifts more
 * than that. A flag only: the camera state stays `visible`.
 */
const LIVENESS_WINDOW_MS = 180_000; // 3 minutes
const LIVENESS_MAX_CENTRE_MOVE = 0.004;
const LIVENESS_MAX_SIZE_CHANGE = 0.004;
/** At a 1 s cadence the window holds 180 samples; fewer than this many (half) is too thin to call. */
const LIVENESS_MIN_SAMPLES = 90;
/** Samples further apart than this (a throttled or frozen page) are not one continuous look: the window starts over. */
const LIVENESS_MAX_GAP_MS = 15_000;

type CameraState = "visible" | "no_face" | "covered" | "unverified";

/** Dead mic = no signal at all (≈ -70 dBFS) for this long — muted at the device or covered. */
const MIC_SAMPLE_MS = 1_000;
const DEAD_MIC_RMS = 0.0003;
const DEAD_MIC_AFTER_MS = 20_000;

/** A state and the moment it actually started. */
interface Timed<T> {
  value: T;
  since: number;
}

/** The fixed states of the flag segments. */
const TAB_HIDDEN: Timed<UsageState> = { value: "hidden", since: 0 };
const DEVICE_VIRTUAL: Timed<UsageState> = { value: "virtual", since: 0 };

function endReasonOf(reason?: DisconnectReason): string {
  if (reason === DisconnectReason.DUPLICATE_IDENTITY) return "duplicate_identity";
  if (reason === DisconnectReason.CLIENT_INITIATED) return "left";
  const name = reason !== undefined ? DisconnectReason[reason] : undefined;
  return name ? name.toLowerCase().slice(0, 32) : "network";
}

/**
 * Keeps one segment open while `active`. A change of `state` doesn't reopen
 * it from "now": the segment is cut at `state.since`, when the new state
 * really began, and continues from there.
 */
function useSegment(
  idRef: React.RefObject<string | null>,
  active: boolean,
  storeId: string,
  room: string | null,
  kind: RecordedUsageKind,
  surface: UsageSurface,
  state: Timed<UsageState> | null = null,
  speaking: () => boolean = () => false,
) {
  // The state at the moment the segment opens; later changes go through transition().
  const stateRef = useRef(state);
  const speakingRef = useRef(speaking);
  useEffect(() => {
    stateRef.current = state;
    speakingRef.current = speaking;
  });

  useEffect(() => {
    if (!active) return;
    const id = usageRecorder.open({
      storeId,
      room,
      kind,
      surface,
      state: stateRef.current?.value ?? null,
      speaking: speakingRef.current(),
    });
    idRef.current = id;
    return () => {
      usageRecorder.close(idRef.current);
      idRef.current = null;
    };
  }, [idRef, active, storeId, room, kind, surface]);

  const value = state?.value ?? null;
  const since = state?.since ?? 0;
  useEffect(() => {
    if (!idRef.current || value === null) return;
    idRef.current = usageRecorder.transition(idRef.current, value, since);
  }, [idRef, value, since]);
}

/* ── Camera: what one sample says ───────────────────────────────────────── */

interface FrameLuma {
  mean: number;
  stddev: number;
}

/** Mean brightness (0-255) and its spread over a small copy of the current frame. */
function measureFrame(ctx: CanvasRenderingContext2D, video: HTMLVideoElement): FrameLuma {
  ctx.drawImage(video, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
  const px = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data;
  let sum = 0;
  let sumSq = 0;
  const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) {
    const y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    sum += y;
    sumSq += y * y;
  }
  const mean = sum / n;
  return { mean, stddev: Math.sqrt(Math.max(0, sumSq / n - mean * mean)) };
}

/**
 * The video's frame counters now (frame-fresh.ts): either one growing proves a new frame arrived.
 * A counter the browser lacks is null; currentTime decides only when both are null.
 */
function frameMarkOf(video: HTMLVideoElement, callbacks: number | null): FrameMark {
  let frames: number | null = null;
  try {
    if (typeof video.getVideoPlaybackQuality === "function") frames = video.getVideoPlaybackQuality().totalVideoFrames;
  } catch {
    /* unsupported: the callback count decides */
  }
  return { time: video.currentTime, frames, callbacks };
}

/**
 * What one sample proves; null = it can't tell this time (the caller keeps the current
 * state, for CANT_TELL_GRACE_MS at most). Never "visible" without a face the detector found.
 */
function verdictOf(sample: {
  frame: FrameLuma | null;
  detector: FaceDetectorStatus;
  face: FaceReading | null;
}): CameraState | null {
  const { frame, detector, face } = sample;
  if (!frame) return null;
  if (frame.mean < COVERED_MEAN_LUMA || frame.stddev < COVERED_LUMA_STDDEV) return "covered";
  if (detector === "unavailable") return "unverified";
  if (detector === "loading" || !face) return null;
  return face.score >= FACE_MIN_CONFIDENCE ? "visible" : "no_face";
}

/** The stretch over which the detected face has stayed inside the "has not moved" limits. */
interface StillWindow {
  since: number;
  lastAt: number;
  samples: number;
  min: FaceBox;
  max: FaceBox;
}

const BOX_FIELDS = ["cx", "cy", "w", "h"] as const;

function boxOf(pick: (field: (typeof BOX_FIELDS)[number]) => number): FaceBox {
  return { cx: pick("cx"), cy: pick("cy"), w: pick("w"), h: pick("h") };
}

/** How far the face's centre has moved and how much its size has changed over the window. */
function spreadOf(w: StillWindow): { dx: number; dy: number; dSize: number } {
  return { dx: w.max.cx - w.min.cx, dy: w.max.cy - w.min.cy, dSize: Math.max(w.max.w - w.min.w, w.max.h - w.min.h) };
}

/**
 * Adds a face sample to the window. If the face moved (or the samples are too far apart
 * to be one look), the window starts over at this sample and `restarted` is true.
 */
function nextStill(prev: StillWindow | null, box: FaceBox, at: number): { window: StillWindow; restarted: boolean } {
  const fresh: StillWindow = { since: at, lastAt: at, samples: 1, min: box, max: box };
  if (!prev) return { window: fresh, restarted: false };
  if (at - prev.lastAt > LIVENESS_MAX_GAP_MS) return { window: fresh, restarted: true };
  const grown: StillWindow = {
    since: prev.since,
    lastAt: at,
    samples: prev.samples + 1,
    min: boxOf((f) => Math.min(prev.min[f], box[f])),
    max: boxOf((f) => Math.max(prev.max[f], box[f])),
  };
  const { dx, dy, dSize } = spreadOf(grown);
  const moved = dx >= LIVENESS_MAX_CENTRE_MOVE || dy >= LIVENESS_MAX_CENTRE_MOVE || dSize >= LIVENESS_MAX_SIZE_CHANGE;
  return moved ? { window: fresh, restarted: true } : { window: grown, restarted: false };
}

const isStaticFace = (w: StillWindow | null, at: number): boolean =>
  w !== null && w.samples >= LIVENESS_MIN_SAMPLES && at - w.since >= LIVENESS_WINDOW_MS;

function livenessDiagnostics(w: StillWindow | null, at: number): LivenessDiagnostics {
  const spread = w ? spreadOf(w) : { dx: 0, dy: 0, dSize: 0 };
  return { stillSince: w?.since ?? null, samples: w?.samples ?? 0, ...spread, isStatic: isStaticFace(w, at) };
}

interface CameraSegments {
  storeId: string;
  room: string;
  surface: UsageSurface;
  cameraIdRef: React.RefObject<string | null>;
  livenessIdRef: React.RefObject<string | null>;
}

/**
 * While the camera is on: samples it every few seconds and keeps the `camera` segment
 * (visible | no_face | covered | unverified) and the `liveness` flag segment up to date.
 *
 * The segments are opened and cut here, not through React state, so a verdict is
 * recorded the moment it is made and with its own back-dated start.
 *
 *  - covered (dark or flat frame) always wins;
 *  - a face / no face needs the detector's answer on this frame;
 *  - detector unavailable (load failed, or still loading after its grace period) -> unverified;
 *  - no verdict possible (detector still loading, no picture, detector error): the
 *    current state is kept for CANT_TELL_GRACE_MS, then -> unverified.
 */
function useCameraSampler(track: MediaStreamTrack | undefined, enabled: boolean, debugKey: string, seg: CameraSegments) {
  const { storeId, room, surface, cameraIdRef, livenessIdRef } = seg;

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    // Opens `unverified`: only fresh face readings (2 in a row) make it `visible`, never the camera merely being on.
    let current: CameraState = "unverified";
    let pending: CameraState = current;
    let pendingSince = 0;
    let streak = 0;
    let cantTellSince: number | null = null;
    /** The last sample that found a face: the face hold runs from here. */
    let lastFaceAt: number | null = null;
    let still: StillWindow | null = null;
    /** The frame counters at the previous sample, and the last sample whose frame had advanced. */
    let lastMark: FrameMark | null = null;
    let lastAdvanceAt: number | null = null;
    /** requestVideoFrameCallback calls so far; null where the browser has no rVFC. */
    let frameCallbacks: number | null = null;
    const label = track?.label ?? "";
    const virtual = isVirtualCameraLabel(label);
    // The same camera in every station room shares one detector answer (face-detector.ts).
    let cameraKey = track?.id ?? "";
    try {
      cameraKey = track?.getSettings().deviceId || cameraKey;
    } catch {
      /* keep the track id */
    }

    cameraIdRef.current = usageRecorder.open({ storeId, room, kind: "camera", surface, state: current });
    usageDebug.setProbe(debugKey, {
      camera: {
        on: true, state: current, mean: null, stddev: null, faceScore: null, detector: faceDetectorNow().status,
        pending: null, streak: 0, sampledAt: null, cantTellSince: null, label, virtual, liveness: null, stillSince: null,
      },
    });

    const video = document.createElement("video");
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_WIDTH;
    canvas.height = SAMPLE_HEIGHT;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    try {
      if (track) {
        video.muted = true;
        video.playsInline = true;
        video.srcObject = new MediaStream([track]);
        video.play().catch(() => {});
      }
    } catch {
      /* no picture: the sampler reports "can't tell", which ends as unverified */
    }

    // Counts presented frames, where the browser calls it (not in a hidden tab, maybe not for a detached video).
    const countFrame = () => {
      if (disposed) return;
      frameCallbacks = (frameCallbacks ?? 0) + 1;
      video.requestVideoFrameCallback(countFrame);
    };
    if (typeof video.requestVideoFrameCallback === "function") {
      frameCallbacks = 0;
      video.requestVideoFrameCallback(countFrame);
    }

    // After a sleep / frozen page the recorder has ended everything at the gap and reopened the
    // camera `unverified`: nothing seen before the gap counts, start over from fresh readings.
    const offGap = usageRecorder.onPageGap(() => {
      current = "unverified";
      pending = current;
      streak = 0;
      cantTellSince = null;
      lastFaceAt = null;
      still = null;
      livenessIdRef.current = null;
      lastMark = null;
      lastAdvanceAt = null;
      usageDebug.setProbe(debugKey, { camera: { state: current, stillSince: null, liveness: livenessDiagnostics(null, Date.now()) } });
    });

    const endLiveness = (at: number) => {
      usageRecorder.close(livenessIdRef.current, { at });
      livenessIdRef.current = null;
    };

    /**
     * Follows the face for the static-face flag, in a hidden tab too: a `visible` verdict is only
     * ever made on a fresh frame (frame-fresh.ts), so a photo held to the camera of a hidden tab is
     * still caught. A frozen frame gives no verdict, never a "face that did not move".
     */
    const followFace = (verdict: CameraState | null, face: FaceReading | null, at: number) => {
      const hidden = document.visibilityState === "hidden";
      const box = verdict === "visible" ? (face?.box ?? null) : null;
      if (box) {
        const step = nextStill(still, box, at);
        still = step.window;
        if (step.restarted) endLiveness(at);
        else if (isStaticFace(still, at) && !livenessIdRef.current) {
          // Back-dated: the face has been still since the window began.
          livenessIdRef.current = usageRecorder.open({ storeId, room, kind: "liveness", surface, state: "static", at: still.since });
        }
        return;
      }
      // A verdict without a face: nothing to follow. "Can't tell" (stale frames, no picture, detector
      // not ready) keeps the window in a visible tab (the gap limit bounds it); in a hidden tab, where
      // frames often stop for good, it starts over.
      if (verdict !== null || hidden) {
        still = null;
        endLiveness(at);
      }
    };

    const sample = () => {
      if (disposed) return;
      // First: a sample right after a sleep must not extend anything across it (runs offGap above).
      usageRecorder.checkPageGap();
      const sampledAt = Date.now();
      const mark = frameMarkOf(video, frameCallbacks);
      if (frameAdvanced(lastMark, mark)) lastAdvanceAt = sampledAt;
      lastMark = mark;
      // A stale, frozen, muted or ended picture proves nothing (a frozen frame still shows a face).
      const fresh =
        !!track && isFrameFresh({ ended: track.readyState === "ended", muted: track.muted, lastAdvanceAt, now: sampledAt });
      const frame = fresh && ctx && video.readyState >= HAVE_CURRENT_DATA ? measureFrame(ctx, video) : null;
      const fd = faceDetectorNow();
      const covered = frame !== null && (frame.mean < COVERED_MEAN_LUMA || frame.stddev < COVERED_LUMA_STDDEV);
      const face = track && frame && !covered && fd.detector ? detectFace(fd.detector, video, cameraKey) : null;
      const verdict = verdictOf({ frame, detector: fd.status, face });
      followFace(verdict, face, sampledAt);

      const waitingSince = verdict === null ? (cantTellSince ?? sampledAt) : null;
      cantTellSince = waitingSince;
      const expired = waitingSince !== null && sampledAt - waitingSince > CANT_TELL_GRACE_MS;
      const reading: CameraState | null = verdict ?? (expired ? "unverified" : null);
      if (verdict === "visible") lastFaceAt = sampledAt;
      const hold = faceHoldStep(current, reading, lastFaceAt, sampledAt);

      if (hold.kind === "hold" || reading === current) {
        streak = 0;
      } else if (hold.kind === "cut" && reading !== null) {
        // No face for the whole hold: the camera stopped being visible at the last face + hold.
        current = reading;
        streak = 0;
        cameraIdRef.current = usageRecorder.transition(cameraIdRef.current, current, hold.at);
      } else if (reading !== null) {
        if (reading === pending && streak > 0) {
          streak += 1;
        } else {
          pending = reading;
          pendingSince = sampledAt; // the first sample that showed the new state
          streak = 1;
        }
        if (streak >= CAMERA_FLIP_SAMPLES) {
          current = reading;
          streak = 0;
          cameraIdRef.current = usageRecorder.transition(cameraIdRef.current, current, pendingSince);
        }
      }

      usageDebug.setProbe(debugKey, {
        camera: {
          on: true,
          state: current,
          fresh,
          mean: frame?.mean ?? null,
          stddev: frame?.stddev ?? null,
          faceScore: face?.score ?? null,
          detector: fd.status,
          pending: streak > 0 ? pending : null,
          streak,
          sampledAt,
          cantTellSince,
          label,
          virtual,
          liveness: livenessDiagnostics(still, sampledAt),
          // Whatever the camera state: a one-sample flicker of the state must not lift the counter's hold.
          stillSince: still?.since ?? null,
        },
      });
    };

    const timer = setInterval(() => {
      try {
        sample();
      } catch {
        /* never break the call */
      }
    }, CAMERA_SAMPLE_MS);

    return () => {
      disposed = true;
      offGap();
      clearInterval(timer);
      usageRecorder.close(livenessIdRef.current);
      livenessIdRef.current = null;
      usageRecorder.close(cameraIdRef.current);
      cameraIdRef.current = null;
      usageDebug.setProbe(debugKey, { camera: { on: false, stillSince: null } });
      try {
        video.pause();
        video.srcObject = null;
      } catch {
        /* ignore */
      }
    };
  }, [track, enabled, debugKey, storeId, room, surface, cameraIdRef, livenessIdRef]);
}

/** What can swap or stop the MediaStreamTrack under a LiveKit track without a re-render. */
const TRACK_CHANGE_EVENTS = [TrackEvent.Restarted, TrackEvent.Muted, TrackEvent.Unmuted, TrackEvent.Ended] as const;

/**
 * The MediaStreamTrack a LiveKit track carries NOW. restartTrack() replaces it and only emits
 * TrackEvent.Restarted, and useLocalParticipant does not re-render for that, so without this
 * the samplers would keep reading the dead track (and its frozen last frame).
 */
function useLiveMediaTrack(track: Track | undefined): MediaStreamTrack | undefined {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!track) return;
    const onChange = () => bump();
    TRACK_CHANGE_EVENTS.forEach((event) => track.on(event, onChange));
    return () => {
      TRACK_CHANGE_EVENTS.forEach((event) => track.off(event, onChange));
    };
  }, [track]);
  return track?.mediaStreamTrack;
}

/**
 * Watches the local mic for a "dead" signal: no sound at all for a long
 * stretch. The dead state is back-dated to when the silence began.
 */
function useMicState(track: MediaStreamTrack | undefined, enabled: boolean, debugKey: string): Timed<"open" | "dead"> {
  const [state, setState] = useState<Timed<"open" | "dead">>(() => ({ value: "open", since: 0 }));

  useEffect(() => {
    if (!enabled || !track) return;
    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let silentSince: number | null = null;
    let isDead = false;
    const buf = new Float32Array(2048);

    try {
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(new MediaStream([track]));
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      audioCtx.resume().catch(() => {});
    } catch {
      analyser = null;
    }

    usageDebug.setProbe(debugKey, { mic: { on: true, state: "open", rms: null, silentSince: null, audio: audioCtx?.state ?? "unavailable", sampledAt: null } });

    const timer = setInterval(() => {
      try {
        // A suspended context reads silence — no verdict rather than a false "dead".
        if (!analyser || audioCtx?.state !== "running") {
          usageDebug.setProbe(debugKey, { mic: { audio: audioCtx?.state ?? "unavailable" } });
          return;
        }
        analyser.getFloatTimeDomainData(buf);
        let sumSq = 0;
        for (let i = 0; i < buf.length; i++) sumSq += buf[i] * buf[i];
        const rms = Math.sqrt(sumSq / buf.length);

        const now = Date.now();
        if (rms < DEAD_MIC_RMS) {
          silentSince ??= now;
          if (!isDead && now - silentSince >= DEAD_MIC_AFTER_MS) {
            isDead = true;
            setState({ value: "dead", since: silentSince });
          }
        } else {
          silentSince = null;
          if (isDead) {
            isDead = false;
            setState({ value: "open", since: now });
          }
        }
        usageDebug.setProbe(debugKey, { mic: { state: isDead ? "dead" : "open", rms, silentSince, audio: "running", sampledAt: now } });
      } catch {
        /* never break the call */
      }
    }, MIC_SAMPLE_MS);

    return () => {
      clearInterval(timer);
      audioCtx?.close().catch(() => {});
      setState({ value: "open", since: 0 });
      usageDebug.setProbe(debugKey, { mic: { on: false } });
    };
  }, [track, enabled, debugKey]);

  return state;
}

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
const isTabHidden = () => document.visibilityState === "hidden";
const notHiddenOnServer = () => false;

/** The browser tab is hidden. The page and the cross-page mini-player live in the same tab, so this covers both. */
function useTabHidden(): boolean {
  return useSyncExternalStore(subscribeVisibility, isTabHidden, notHiddenOnServer);
}

/** Until the probe's first effect reads the room's state: down, nothing seen. */
const LINK_BEFORE_MOUNT: TalkLink = initialLink(false, 0);

/**
 * A speaking event, seen by both talking recorders (mic talking time and `speak`). Checks for a
 * page gap FIRST, so a wake found here splits everything (and clears the probe's own ids through
 * onPageGap) before the event is applied to what is left: a start then counts from this event.
 * A start during an outage is ignored. Returns whether a start counts.
 */
function acceptSpeaking(link: React.RefObject<TalkLink>, speaking: boolean): boolean {
  usageRecorder.checkPageGap();
  const step = speakingEvent(link.current, speaking);
  link.current = step.link;
  return step.start;
}

/** The key a tile's measurements are kept under in usageDebug (read by the tile's "won't count" notices). */
export function probeKeyOf(surface: UsageSurface, room: string): string {
  return `${surface}:${room}`;
}

export function UsageProbe({ storeId, room, surface, isMain, talkAll = false }: UsageProbeProps) {
  const lkRoom = useRoomContext();
  const connectionState = useConnectionState(lkRoom);
  const { isMicrophoneEnabled, isCameraEnabled, microphoneTrack, cameraTrack, localParticipant } =
    useLocalParticipant();

  // Reconnecting keeps the session open; only a real disconnect ends it. TALKING does not survive
  // an outage, though: see the link below.
  const connected =
    connectionState === ConnectionState.Connected ||
    connectionState === ConnectionState.Reconnecting ||
    connectionState === ConnectionState.SignalReconnecting;

  const sessionId = useRef<string | null>(null);
  const mainId = useRef<string | null>(null);
  const cameraId = useRef<string | null>(null);
  const micId = useRef<string | null>(null);
  const tabId = useRef<string | null>(null);
  const deviceId = useRef<string | null>(null);
  const livenessId = useRef<string | null>(null);
  const speakId = useRef<string | null>(null);
  /**
   * The room's link for talking (lib/screen-usage/talk-link.ts), kept off React so events see it at
   * once. Set from the room's real state by the effect below, which runs before any segment opens.
   */
  const link = useRef<TalkLink>(LINK_BEFORE_MOUNT);

  // The moment the room leaves Connected (Reconnecting / SignalReconnecting / Disconnected), talking
  // stops there: `speak` closes and the mic's talking time stops. LiveKit's isSpeaking is not updated
  // during an outage, so after Reconnected only a fresh speaking-start event counts again.
  useEffect(() => {
    link.current = initialLink(lkRoom.state === ConnectionState.Connected, Date.now());
    const onState = (state: ConnectionState) => {
      // The last moment the page was alive: an outage noticed on waking from a sleep began before it.
      const now = usageRecorder.aliveUntil();
      const step = linkStep(link.current, state === ConnectionState.Connected, now);
      link.current = step.link;
      if (step.cutAt === null) return;
      usageRecorder.close(speakId.current, { at: step.cutAt });
      speakId.current = null;
      usageRecorder.setSpeaking(micId.current, false, step.cutAt);
      usageDebug.setProbe(probeKeyOf(surface, room), { speaking: false });
    };
    // After a sleep / frozen page the recorder ended talking at the gap; the flag from before it is stale too.
    const offGap = usageRecorder.onPageGap(() => {
      link.current = linkAfterGap(link.current);
    });
    lkRoom.on(RoomEvent.ConnectionStateChanged, onState);
    return () => {
      lkRoom.off(RoomEvent.ConnectionStateChanged, onState);
      offGap();
    };
  }, [lkRoom, surface, room]);

  useSegment(sessionId, connected, storeId, room, "session", surface);
  useSegment(mainId, connected && (isMain || surface === "pip"), storeId, room, "main", surface);

  // Close the session with the real reason (this also pushes the journal right away).
  useEffect(() => {
    const onDisconnected = (reason?: DisconnectReason) => {
      // The last moment the page was alive: a disconnect noticed on waking from a sleep ends before the sleep.
      const at = usageRecorder.aliveUntil();
      // Talking ended when the link was lost (the Reconnecting before this), not at the disconnect.
      const talkEnd = disconnectCutAt(link.current, at);
      usageRecorder.close(speakId.current, { at: talkEnd });
      usageRecorder.setSpeaking(micId.current, false, talkEnd);
      [speakId, micId, cameraId, livenessId, deviceId, tabId, mainId].forEach((id) => usageRecorder.close(id.current, { at }));
      usageRecorder.close(sessionId.current, { endReason: endReasonOf(reason), at });
    };
    lkRoom.on(RoomEvent.Disconnected, onDisconnected);
    return () => {
      lkRoom.off(RoomEvent.Disconnected, onDisconnected);
    };
  }, [lkRoom]);

  // Flag: the tab is hidden while this tile is connected.
  const tabHidden = useTabHidden();
  useSegment(tabId, connected && tabHidden, storeId, room, "tab", surface, TAB_HIDDEN);

  // What this tile measures, for the live debug panel.
  const debugKey = probeKeyOf(surface, room);
  useEffect(() => {
    usageDebug.setProbe(debugKey, { room, surface, isMain, connected, talkAll, tabHidden });
  }, [debugKey, room, surface, isMain, connected, talkAll, tabHidden]);

  const camOn = connected && isCameraEnabled;
  const camTrack = useLiveMediaTrack(cameraTrack?.track);
  useCameraSampler(camTrack, camOn, debugKey, { storeId, room, surface, cameraIdRef: cameraId, livenessIdRef: livenessId });

  // Flag: the camera is on and its name looks like a virtual camera.
  useSegment(deviceId, camOn && isVirtualCameraLabel(camTrack?.label ?? ""), storeId, room, "device", surface, DEVICE_VIRTUAL);

  // Talk to All publishes the mic into every room: only the main tile records it, once, as talk_all.
  const micKind: UsageKind = talkAll ? "talk_all" : "mic";
  const micOn = connected && isMicrophoneEnabled && (!talkAll || isMain);
  const micTrack = useLiveMediaTrack(microphoneTrack?.track);
  const mic = useMicState(micTrack, micOn, debugKey);
  useSegment(micId, micOn, storeId, talkAll ? null : room, micKind, surface, micOn ? mic : null, () =>
    canCarrySpeaking(link.current) && localParticipant.isSpeaking,
  );

  // Suspected playback (a song or a recording next to the mic): a flag with a short clip, for review
  // (lib/screen-usage/playback-watch.ts). One watcher per page; it changes no counted time.
  useEffect(() => {
    if (!micOn || !micTrack) return;
    return playbackWatch.attach(debugKey, {
      track: micTrack,
      storeId,
      room: talkAll ? null : room,
      speaking: () => canCarrySpeaking(link.current) && localParticipant.isSpeaking,
    });
  }, [micOn, micTrack, debugKey, storeId, room, talkAll, localParticipant]);

  // Exact talking time: every speaking start/stop, at the moment it happens (a start only while the link is up).
  useEffect(() => {
    const onSpeaking = (speaking: boolean) => {
      const start = acceptSpeaking(link, speaking);
      if (speaking && !start) return;
      usageRecorder.setSpeaking(micId.current, speaking);
      usageDebug.setProbe(debugKey, { speaking });
    };
    localParticipant.on(ParticipantEvent.IsSpeakingChanged, onSpeaking);
    return () => {
      localParticipant.off(ParticipantEvent.IsSpeakingChanged, onSpeaking);
    };
  }, [localParticipant, debugKey]);

  // Talking (`speak`): LiveKit says the manager is speaking AND this tile publishes the mic, unmuted, into its room.
  const speakOn = connected && isMicrophoneEnabled;
  useEffect(() => {
    if (!speakOn) return;
    // acceptSpeaking() (and the check before the flag read below) has already run the page-gap check,
    // so an id left from before a sleep is cleared (onPageGap below) before this decides whether one is open.
    const open = () => {
      speakId.current ??= usageRecorder.open({ storeId, room, kind: SPEAK_KIND, surface });
    };
    // At the speaking-stop event: that is when LiveKit says the speaking ended.
    const close = () => {
      usageRecorder.close(speakId.current);
      speakId.current = null;
    };
    const onSpeaking = (speaking: boolean) => {
      if (acceptSpeaking(link, speaking)) open();
      else if (!speaking) close();
    };
    // The recorder closed `speak` at the gap. A speaking flag from before the sleep proves nothing now:
    // the next speaking event (checked for the gap first, see acceptSpeaking) opens it again.
    const offGap = usageRecorder.onPageGap(() => {
      speakId.current = null;
    });
    // Mic just published while speaking: the flag is trusted only on a link that had no outage or gap since its last event.
    usageRecorder.checkPageGap();
    if (canCarrySpeaking(link.current) && localParticipant.isSpeaking) open();
    localParticipant.on(ParticipantEvent.IsSpeakingChanged, onSpeaking);
    return () => {
      localParticipant.off(ParticipantEvent.IsSpeakingChanged, onSpeaking);
      offGap();
      close();
    };
  }, [speakOn, localParticipant, storeId, room, surface]);

  // Declared last so it runs after the camera and mic cleanups, which still write to this tile's entry.
  useEffect(() => () => usageDebug.removeProbe(debugKey), [debugKey]);

  return null;
}
