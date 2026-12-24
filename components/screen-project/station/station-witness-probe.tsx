"use client";

/**
 * The station as a witness (see lib/station-witness and the shared contract §5).
 *
 * Rendered inside the station tile's <LiveKitRoom>, only by the secret-link
 * station page and only for standard stations. Every decision is made from
 * FACTS only (lib/station-witness/decisions.ts): the station kit's local facts
 * (`http://127.0.0.1:47613/facts`, kit-link.ts), what the page itself plays and
 * what WebRTC says arrived. A missing fact never accuses anyone: no row, no badge.
 * It records, and reports straight to ScreensPizza:
 *  - online    connected to the station's room (Reconnecting keeps it open)
 *  - manager   the user id of the manager connected
 *  - display   shown | hidden: with kit facts, the station window is in front, fills
 *              its monitor, a monitor exists and the display is not off; without
 *              them, hidden only when the browser says the page is hidden
 *  - audio     heard | silent, while the page plays a manager's microphone: the
 *              page's own mute / level, and with kit facts the Windows endpoint
 *              (missing, muted, level, level × page level, meter stuck at 0 while
 *              a manager's speech arrives)
 *  - camera    ok | covered | missing: the station's own camera (dark / flat frame;
 *              missing = unplugged or no live track)
 *  - mic       missing | dead: only trouble; dead only from the kit's capture meter
 *  - talk      per manager: their voice arrives at speaking level (manager-media.ts)
 *  - video     per manager: their camera frames arrive and are decoded
 *  - hear      per manager: their microphone audio arrives (subscribed, unmuted, decoded
 *              samples advancing), whatever its level: the station only confirms the audio
 *              arrives; talking is the manager's own speaking detection (`speak`)
 * and it tells the managers in the room the same thing every 5 s over the
 * `station-witness` data message (video and hear as per-manager maps).
 *
 * The acoustic speaker check (speaker-check.ts) and the browser dead-mic RMS run
 * only with `?debug=1`, for comparison; they decide nothing.
 *
 * It only READS the room and the station's own tracks, with one exception: when
 * the camera or microphone track is gone it tries every 15 s to bring it back
 * (device-health.ts). Every failure is swallowed, so it cannot affect the call.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useConnectionState, useLocalParticipant, useRemoteParticipants, useRoomContext } from "@livekit/components-react";
import { ConnectionState, RoomEvent, Track, type Room } from "livekit-client";
import { witnessRecorder, type WitnessKind, type WitnessState } from "@/lib/station-witness/recorder";
import type { KitFacts } from "@/lib/station-witness/kit-facts";
import {
  MIN_AUDIBLE_LEVEL,
  NO_ZERO_PEAK,
  decideAudio,
  decideDisplay,
  decideMic,
  outputEndpoint,
  zeroPeakStep,
  type ZeroPeakTally,
  type AudioReason,
  type DisplayReason,
} from "@/lib/station-witness/decisions";
import {
  createSpeakerCheck,
  speakerTuning,
  quietly,
  type AudioVerdict,
  type SpeakerCheck,
  type SpeakerStatus,
} from "./speaker-check";
import { cameraLiveNow, useDeadMic, useDeviceCensus, useTrackHealth, type DeviceCensus } from "./device-health";
import { readMonitor, type MonitorReading } from "./monitor";
import { setKitCameraReader, useKitFacts, type KitFactsReading } from "./kit-link";
import { useSendStallHeal } from "./send-stall-heal";
import { managerUserIdOf, useManagerMedia, type ManagerMediaDebug } from "./manager-media";
import { broadcastLiveRows } from "./live-rows";
import {
  STATION_WITNESS_REPEAT_MS,
  STATION_WITNESS_TOPIC,
  STATION_WITNESS_TYPE,
  STATION_WITNESS_VERSION,
  type StationWitnessMsg,
  type WitnessCamera,
} from "./witness-message";

export interface StationWitnessProbeProps {
  /** The secret from the station's URL. */
  linkKey: string;
  /** This device's secret (localStorage `station-device-secret`). */
  device: string;
  /** The page has manager audio switched off (Sound off). */
  pageMuted: boolean;
  /** The page's playback level for manager audio, 0..1 (what the manager set from the app). */
  pageLevel: number;
  /** false: the manager switched the station's microphone / camera off on purpose (not "missing"). */
  micWanted?: boolean;
  cameraWanted?: boolean;
  /** `?debug=1`: show the live readings and decisions as a small overlay. */
  debug?: boolean;
}

/* ── Camera (same test and thresholds as the manager probe's useCameraState) ── */

/** Covered camera = very dark, or a flat image (a finger, tape, a shutter). */
const CAMERA_SAMPLE_MS = 3_000;
const COVERED_MEAN_LUMA = 20;
const COVERED_LUMA_STDDEV = 3;
/** Consecutive identical readings needed before the camera state changes. */
const CAMERA_FLIP_SAMPLES = 2;
const SAMPLE_WIDTH = 32;
const SAMPLE_HEIGHT = 18;
const RGBA_CHANNELS = 4;
const GREEN_CHANNEL = 1;
const BLUE_CHANNEL = 2;
const LUMA_RED = 0.299;
const LUMA_GREEN = 0.587;
const LUMA_BLUE = 0.114;
/** HTMLMediaElement.HAVE_CURRENT_DATA */
const VIDEO_HAS_FRAME = 2;

const DEBUG_REFRESH_MS = 1_000;
const DEBUG_DECIMALS = 1;
const LEVEL_DECIMALS = 2;
const PERCENT = 100;
const MS_PER_SECOND = 1_000;
/** A debug overlay line is keyed by its first words (its label). */
const DEBUG_KEY_WORDS = 2;
/** The browser's own name for "whatever Windows uses by default". */
const DEFAULT_OUTPUT_ID = "default";

/** A state and the moment it actually started. */
interface Timed<T> {
  value: T;
  since: number;
}

interface DisplayState extends Timed<"shown" | "hidden"> {
  reason: DisplayReason | null;
}

interface AudioState extends Timed<"heard" | "silent"> {
  reason: AudioReason | null;
}

type CameraReading = "ok" | "covered";

interface CameraDiagnostics {
  on: boolean;
  state: CameraReading;
  mean: number | null;
  stddev: number | null;
  pending: CameraReading | null;
  sampledAt: number | null;
}

const CAMERA_OFF: CameraDiagnostics = { on: false, state: "ok", mean: null, stddev: null, pending: null, sampledAt: null };

/** What `window.__stationWitness.snapshot()` returns: the live readings and decisions. */
export interface StationWitnessDebug {
  online: boolean;
  /** What the browser says about the page (no longer decides anything). */
  page: { visibility: string; focused: boolean; coverage: number | null };
  kit: { facts: KitFacts | null; last: KitFacts | null; ageMs: number | null; failures: number };
  decisions: {
    display: { state: "shown" | "hidden"; reason: DisplayReason | null } | null;
    audio: { state: "heard" | "silent"; reason: AudioReason | null } | null;
    mic: "ok" | "missing" | "dead" | "off";
    camera: WitnessCamera;
  };
  sound: { muted: boolean; level: number; output: string | null; endpoint: string | null; zeroPeakMs: number };
  managers: { playing: boolean; talking: boolean; each: ManagerMediaDebug[] };
  monitor: MonitorReading;
  devices: DeviceCensus;
  camera: CameraDiagnostics;
  /** `?debug=1` only, for comparison: the old acoustic check and the browser's dead-mic reading. */
  acoustic: SpeakerStatus | null;
  browserMicDead: boolean;
  recorder: ReturnType<typeof witnessRecorder.snapshot>;
}

declare global {
  interface Window {
    __stationWitness?: {
      /** Live-editable thresholds of the (debug-only) acoustic speaker check. */
      tuning: typeof speakerTuning;
      snapshot: () => StationWitnessDebug;
      pushNow: () => void;
    };
  }
}

/* ── Readings ──────────────────────────────────────────────────────────── */

function screenCoverage(): number | null {
  const screenArea = window.screen.width * window.screen.height;
  if (!(screenArea > 0)) return null;
  return (window.outerWidth * window.outerHeight) / screenArea;
}

/** Mean brightness and spread of one small frame. */
function frameLuma(px: Uint8ClampedArray): { mean: number; stddev: number } {
  const n = px.length / RGBA_CHANNELS;
  const lumas = Array.from(
    { length: n },
    (_, i) =>
      LUMA_RED * px[i * RGBA_CHANNELS] +
      LUMA_GREEN * px[i * RGBA_CHANNELS + GREEN_CHANNEL] +
      LUMA_BLUE * px[i * RGBA_CHANNELS + BLUE_CHANNEL],
  );
  const mean = lumas.reduce((sum, y) => sum + y, 0) / n;
  const meanSq = lumas.reduce((sum, y) => sum + y * y, 0) / n;
  return { mean, stddev: Math.sqrt(Math.max(0, meanSq - mean * mean)) };
}

/** The label of the output the page chose; null = the browser's default output. */
function chosenOutputLabel(room: Room, devices: DeviceCensus): string | null {
  try {
    const id = room.getActiveDevice("audiooutput");
    if (!id || id === DEFAULT_OUTPUT_ID) return null;
    return devices.outputs.find((d) => d.deviceId === id)?.label || null;
  } catch {
    return null;
  }
}

/* ── Hooks ─────────────────────────────────────────────────────────────── */

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
const readVisibility = () => document.visibilityState;
const visibleOnServer = () => "visible" as DocumentVisibilityState;

/**
 * The manager connected to this station, as a witness state (their user id) and the moment
 * they were first seen. Null with no manager in the room, or one whose token carries no user
 * id (a dashboard page opened before the update).
 */
function useConnectedManager(): Timed<WitnessState> | null {
  const participants = useRemoteParticipants();
  const userId = participants.map(managerUserIdOf).find((id) => id !== null) ?? null;
  const [manager, setManager] = useState<Timed<WitnessState> | null>(null);

  useEffect(() => {
    // On the next tick: the moment is read outside render, and state is set from a callback.
    const timer = setTimeout(() => {
      setManager(userId === null ? null : { value: userId, since: Date.now() });
    }, 0);
    return () => clearTimeout(timer);
  }, [userId]);

  return manager;
}

/**
 * Keeps one witness segment open while `active`. A change of `state` doesn't
 * reopen it from "now": the segment is cut at `state.since`, when the new state
 * really began, and continues from there. With `backdate`, the segment also
 * OPENS at `state.since` (a state proven later that began earlier).
 */
function useWitnessSegment(
  active: boolean,
  kind: WitnessKind,
  state: Timed<WitnessState> | null = null,
  backdate = false,
): React.RefObject<string | null> {
  const idRef = useRef<string | null>(null);
  // The state at the moment the segment opens; later changes go through transition().
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    if (!active) return;
    const initial = stateRef.current;
    idRef.current = witnessRecorder.open({
      kind,
      state: initial?.value ?? null,
      at: backdate && initial && initial.since > 0 ? initial.since : undefined,
    });
    return () => {
      witnessRecorder.close(idRef.current);
      idRef.current = null;
    };
  }, [active, kind, backdate]);

  const value = state?.value ?? null;
  const since = state?.since ?? 0;
  useEffect(() => {
    if (!idRef.current || value === null) return;
    idRef.current = witnessRecorder.transition(idRef.current, value, since);
  }, [value, since]);

  return idRef;
}

/** "off" from the moment a manager switched the device off from the dashboard; null while it is wanted. */
function useSwitchedOff(off: boolean): Timed<"off"> | null {
  const [since, setSince] = useState<number | null>(null);
  useEffect(() => {
    setSince(off ? Date.now() : null);
  }, [off]);
  return off && since !== null ? { value: "off", since } : null;
}

/**
 * Samples the station's own camera every few seconds: covered = a very dark or
 * flat frame. Two identical readings in a row change the state, back-dated to
 * the first of them.
 */
function useCameraState(
  track: MediaStreamTrack | undefined,
  enabled: boolean,
): { state: Timed<CameraReading>; diagnostics: React.RefObject<CameraDiagnostics> } {
  const [state, setState] = useState<Timed<CameraReading>>(() => ({ value: "ok", since: 0 }));
  const diagnostics = useRef<CameraDiagnostics>(CAMERA_OFF);

  useEffect(() => {
    if (!enabled || !track) return;
    let disposed = false;
    let current: CameraReading = "ok";
    let pending: CameraReading = "ok";
    let pendingSince = 0;
    let streak = 0;
    const video = document.createElement("video");
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_WIDTH;
    canvas.height = SAMPLE_HEIGHT;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    diagnostics.current = { on: true, state: "ok", mean: null, stddev: null, pending: null, sampledAt: null };

    try {
      video.muted = true;
      video.playsInline = true;
      video.srcObject = new MediaStream([track]);
      void quietly(video.play());
    } catch {
      return;
    }

    const sample = () => {
      if (disposed || !ctx || video.readyState < VIDEO_HAS_FRAME) return;
      const sampledAt = Date.now();
      ctx.drawImage(video, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
      const { mean, stddev } = frameLuma(ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data);
      const reading: CameraReading = mean < COVERED_MEAN_LUMA || stddev < COVERED_LUMA_STDDEV ? "covered" : "ok";

      if (reading === current) {
        streak = 0;
      } else if (reading === pending && streak > 0) {
        streak += 1;
      } else {
        pending = reading;
        pendingSince = sampledAt; // the first sample that showed the new state
        streak = 1;
      }
      if (streak >= CAMERA_FLIP_SAMPLES) {
        current = reading;
        streak = 0;
        setState({ value: current, since: pendingSince });
      }
      diagnostics.current = { on: true, state: current, mean, stddev, pending: streak > 0 ? pending : null, sampledAt };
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
      clearInterval(timer);
      setState({ value: "ok", since: 0 });
      diagnostics.current = { ...diagnostics.current, on: false };
      try {
        video.pause();
        video.srcObject = null;
      } catch {
        /* ignore */
      }
    };
  }, [track, enabled]);

  return { state, diagnostics };
}

/** The remote audio this page is playing: every other participant's microphone and shared-screen sound. */
function playedTracksOf(room: Room): MediaStreamTrack[] {
  return Array.from(room.remoteParticipants.values())
    .flatMap((participant) => Array.from(participant.audioTrackPublications.values()))
    .filter((publication) => publication.isSubscribed && !publication.isMuted)
    .map((publication) => publication.track?.mediaStreamTrack)
    .filter((track): track is MediaStreamTrack => track !== undefined);
}

/**
 * `?debug=1` only: the old acoustic speaker check, kept for comparison on real hardware. Its
 * verdict decides nothing. It opens a second raw capture of the station microphone.
 */
function useAcousticCheck(room: Room, enabled: boolean, speakerMuted: boolean): React.RefObject<SpeakerCheck | null> {
  const engineRef = useRef<SpeakerCheck | null>(null);
  const mutedRef = useRef(speakerMuted);
  useEffect(() => {
    mutedRef.current = speakerMuted;
    engineRef.current?.setAppMuted(speakerMuted);
  }, [speakerMuted]);

  useEffect(() => {
    if (!enabled) return;
    let engine: SpeakerCheck | null = null;
    try {
      engine = createSpeakerCheck({
        getMicDeviceId: () => {
          try {
            const track = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
            return track?.mediaStreamTrack.getSettings().deviceId || undefined;
          } catch {
            return undefined;
          }
        },
        getPlayedTracks: () => {
          try {
            return playedTracksOf(room);
          } catch {
            return [];
          }
        },
        onVerdict: (_verdict: AudioVerdict | null) => undefined, // shown in the overlay only
      });
      engine.setAppMuted(mutedRef.current);
    } catch {
      engine = null;
    }
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      try {
        engine?.dispose();
      } catch {
        /* ignore */
      }
    };
  }, [room, enabled]);

  return engineRef;
}

/* ── Debug overlay (`?debug=1`) ────────────────────────────────────────── */

function fmt(value: number | null | undefined, decimals = DEBUG_DECIMALS): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(decimals) : "–";
}

function yesNo(value: boolean | null | undefined): string {
  if (value === null || value === undefined) return "unknown";
  return value ? "yes" : "NO";
}

function kitLines(d: StationWitnessDebug): string[] {
  const facts = d.kit.facts;
  const shown = facts ?? d.kit.last;
  const head = facts
    ? `kit: ${facts.kit || "?"} · facts ${fmt((d.kit.ageMs ?? 0) / MS_PER_SECOND)} s old`
    : `kit: NO FACTS${d.kit.last ? ` (stale, last ${fmt((d.kit.ageMs ?? 0) / MS_PER_SECOND)} s ago)` : ""} · failed ${d.kit.failures}× in a row`;
  if (!shown) return [head];
  const s = shown.display;
  const speakers = shown.speakers.length
    ? shown.speakers
        .map((sp) => `"${sp.name}"${sp.default ? " [default]" : ""} ${sp.level}%${sp.muted ? " MUTED" : ""} peak ${fmt(sp.peak, LEVEL_DECIMALS)}`)
        .join(" | ")
    : "NONE";
  const mic = shown.mic
    ? `"${shown.mic.name}" present ${yesNo(shown.mic.present)}${shown.mic.muted ? " MUTED" : ""} · peak ${fmt(shown.mic.peak, LEVEL_DECIMALS)} · at 0 for ${shown.mic.zeroFor} s`
    : "not reported";
  return [
    head,
    `kit screen: in front ${yesNo(s.front)} · full screen ${yesNo(s.fullscreen)} · monitors ${s.monitors} · display on ${yesNo(s.displayOn)}`,
    `kit speakers: ${speakers}`,
    `kit mic: ${mic}`,
  ];
}

function debugLines(d: StationWitnessDebug): string[] {
  const dec = d.decisions;
  const managers = d.managers.each.length
    ? d.managers.each
        .map((m) => `#${m.userId} level ${fmt(m.level, LEVEL_DECIMALS)} talk ${m.talking ? "YES" : "no"} · hear ${m.hearing ? "yes" : "NO"} · video ${m.video ? "yes" : "NO"} (frames ${m.frames ?? "–"})`)
        .join(" | ")
    : "none";
  const acoustic = d.acoustic;
  return [
    `online ${d.online ? "yes" : "no"} · page ${d.page.visibility}${d.page.focused ? "" : " (unfocused)"} · covers ${fmt(d.page.coverage)}`,
    ...kitLines(d),
    `→ display: ${dec.display ? `${dec.display.state}${dec.display.reason ? ` (${dec.display.reason})` : ""}` : "unknown (no row)"}`,
    `sound: ${d.sound.muted ? "OFF" : "on"} · level ${Math.round(d.sound.level * PERCENT)}% · output "${d.sound.output ?? "default"}" → endpoint ${d.sound.endpoint ? `"${d.sound.endpoint}"` : "–"} · needs ${Math.round(MIN_AUDIBLE_LEVEL * PERCENT)}%`,
    `→ audio: ${dec.audio ? `${dec.audio.state}${dec.audio.reason ? ` (${dec.audio.reason})` : ""}` : "unknown (no row)"} · playing ${d.managers.playing ? "yes" : "no"} · talking ${d.managers.talking ? "yes" : "no"} · speaker meter at 0 for ${fmt(d.sound.zeroPeakMs / MS_PER_SECOND)} s of talking`,
    `→ mic: ${dec.mic} · camera ${dec.camera} · luma ${fmt(d.camera.mean)} · spread ${fmt(d.camera.stddev)}${d.camera.pending ? ` · pending ${d.camera.pending}` : ""}`,
    `managers: ${managers}`,
    `debug only, decides nothing: acoustic check ${acoustic?.verdict ?? "–"} (alike ${fmt(acoustic?.lastWindow?.correlation ?? null)}, capture ${acoustic?.capture ?? "none"}) · browser mic RMS dead ${d.browserMicDead ? "YES" : "no"}`,
    `monitor ${d.monitor.noMonitor ? `GONE (${d.monitor.why})` : "ok"} · screens ${d.monitor.screens ?? "–"} · devices cams ${d.devices.cameras ?? "–"} mics ${d.devices.mics ?? "–"} speakers ${d.devices.speakers ?? "–"}`,
    `journal ${d.recorder.pending} rows (${d.recorder.open} open) · last push ${d.recorder.lastPush ? `${d.recorder.lastPush.status ?? "failed"} (${d.recorder.lastPush.count})` : "–"}`,
  ];
}

function DebugOverlay({ read }: { read: () => StationWitnessDebug }) {
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    const refresh = () => {
      try {
        setLines(debugLines(read()));
      } catch {
        /* ignore */
      }
    };
    refresh();
    const timer = setInterval(refresh, DEBUG_REFRESH_MS);
    return () => clearInterval(timer);
  }, [read]);

  return (
    <div
      data-slot="station-witness-debug"
      className="pointer-events-none fixed left-2 top-2 z-50 max-w-[92vw] select-none rounded-md bg-black/75 px-2.5 py-2 font-mono text-[0.65rem] leading-relaxed text-white/90 shadow-lg"
    >
      {lines.map((line) => (
        <div key={line.split(" ", DEBUG_KEY_WORDS).join(" ")} className="whitespace-pre-wrap">
          {line}
        </div>
      ))}
    </div>
  );
}

/* ── The probe ─────────────────────────────────────────────────────────── */

/**
 * The camera segment's state: missing wins, then covered, else ok. A state can
 * never begin before the track came (back) alive — otherwise "ok" after an
 * unplugged camera would be back-dated over the time it was missing.
 */
function cameraStateOf(
  missing: { since: number } | null,
  liveSince: number,
  covered: Timed<CameraReading>,
): Timed<"ok" | "covered" | "missing"> {
  if (missing) return { value: "missing", since: missing.since };
  return { value: covered.value, since: Math.max(covered.since, liveSince) };
}

interface Decided {
  display: DisplayState | null;
  audio: AudioState | null;
  mic: Timed<"missing" | "dead"> | null;
  zeroPeakMs: number;
}

const NOTHING_DECIDED: Decided = { display: null, audio: null, mic: null, zeroPeakMs: 0 };

/** Keeps `prev` (and its start) while the value is the same; else the new state from `since`. */
function keepOrStart<T extends { value: string; since: number }>(prev: T | null, next: Omit<T, "since"> | null, since: number): T | null {
  if (!next) return null;
  if (prev && prev.value === next.value) return { ...prev, ...next, since: prev.since };
  return { ...next, since } as T;
}

export function StationWitnessProbe({
  linkKey,
  device,
  pageMuted,
  pageLevel,
  micWanted = true,
  cameraWanted = true,
  debug = false,
}: StationWitnessProbeProps) {
  const room = useRoomContext();
  const connectionState = useConnectionState(room);
  const { cameraTrack, microphoneTrack } = useLocalParticipant();

  // Reconnecting keeps everything open; only a real disconnect ends it.
  const connected =
    connectionState === ConnectionState.Connected ||
    connectionState === ConnectionState.Reconnecting ||
    connectionState === ConnectionState.SignalReconnecting;

  // Who is reporting — before any segment opens (effects run in order).
  useEffect(() => {
    witnessRecorder.configure(linkKey, device);
  }, [linkKey, device]);

  const onlineId = useWitnessSegment(connected, "online");
  // In the call but no media leaving: re-join, and tell the kit (send-stall-heal.ts).
  useSendStallHeal(room, connected);

  // Which manager is connected: every other segment is filed under them by the backend.
  const manager = useConnectedManager();
  const managerId = useWitnessSegment(connected && manager !== null, "manager", manager);

  // Facts: the kit's (every second), the page's own, and what WebRTC says arrived per manager.
  const kit = useKitFacts(connected);
  const visibility = useSyncExternalStore(subscribeVisibility, readVisibility, visibleOnServer);
  const devices = useDeviceCensus();
  const media = useManagerMedia(room, connected);
  const sinkLabel = chosenOutputLabel(room, devices);

  // Camera: missing (unplugged / no live track), else covered or ok.
  const cameraHealth = useTrackHealth(room, Track.Source.Camera, connected && cameraWanted, devices.cameras);
  const { state: covered, diagnostics: cameraDiagnostics } = useCameraState(
    cameraTrack?.track?.mediaStreamTrack,
    cameraHealth.live,
  );
  // For the kit's page-health guard (kit-link.ts): the camera is read at each 10 s report. Not
  // expected (null) when a manager switched it off or the PC lists no camera at all.
  const cameraExpected = connected && cameraWanted && devices.cameras !== 0;
  useEffect(() => {
    if (!cameraExpected) return;
    return setKitCameraReader(() => cameraLiveNow(room));
  }, [room, cameraExpected]);
  const cameraKnown = cameraHealth.live || cameraHealth.missing !== null;
  const camera = cameraStateOf(cameraHealth.missing, cameraHealth.liveSince, covered);
  // Switched off by a manager: recorded as "off" (the report does not count it as present time
  // for them, and who did it is in the control log), never as unplugged.
  const cameraOff = useSwitchedOff(connected && !cameraWanted);
  const cameraId = useWitnessSegment(cameraOff !== null || cameraKnown, "camera", cameraOff ?? (cameraKnown ? camera : null));

  const micHealth = useTrackHealth(room, Track.Source.Microphone, connected && micWanted, devices.mics);
  const micMissingSince = micHealth.missing?.since ?? null;

  // Every decision, re-made on every kit reading (each second) and on every change of the page's own facts.
  const [decided, setDecided] = useState<Decided>(NOTHING_DECIDED);
  const zeroPeak = useRef<ZeroPeakTally>(NO_ZERO_PEAK);
  useEffect(() => {
    const now = Date.now();
    const facts = kit.facts;
    const endpoint = facts ? outputEndpoint(facts.speakers, sinkLabel) : null;
    // Talking time with the endpoint meter at exactly 0, added up across bursts (zeroPeakStep()).
    zeroPeak.current = zeroPeakStep(zeroPeak.current, now, media.talking, endpoint?.peak ?? null);
    const zeroPeakMs = zeroPeak.current.ms;
    const zeroPeakSince = zeroPeak.current.firstAt;

    const display = decideDisplay(facts, visibility);
    const audio = decideAudio({ playing: media.playing, pageMuted, pageLevel, facts, sinkLabel, zeroPeakWhileTalkMs: zeroPeakMs });
    const mic = decideMic(facts, micMissingSince, now);
    setDecided((prev) => ({
      display: keepOrStart<DisplayState>(prev.display, display, now),
      // "Nothing came out" is proven from the moment the meter stopped while speech arrived.
      audio: keepOrStart<AudioState>(prev.audio, audio, audio?.reason === "no_output" && zeroPeakSince !== null ? zeroPeakSince : now),
      mic: keepOrStart<Timed<"missing" | "dead">>(prev.mic, mic && { value: mic.value }, mic?.since ?? now),
      zeroPeakMs,
    }));
  }, [kit, visibility, media.playing, media.talking, pageMuted, pageLevel, sinkLabel, micMissingSince]);
  useEffect(() => {
    if (connected) return;
    zeroPeak.current = NO_ZERO_PEAK;
    setDecided(NOTHING_DECIDED);
  }, [connected]);

  const displayId = useWitnessSegment(connected && decided.display !== null, "display", decided.display);
  const audioId = useWitnessSegment(connected && decided.audio !== null, "audio", decided.audio, true);
  const micOff = useSwitchedOff(connected && !micWanted);
  const micTrouble = micWanted ? decided.mic : null;
  const micId = useWitnessSegment(micOff !== null || micTrouble !== null, "mic", micOff ?? micTrouble, true);

  // `?debug=1` only, for comparison: the old acoustic check and the browser's dead-mic RMS.
  const acousticRef = useAcousticCheck(room, connected && debug, pageMuted || pageLevel <= 0);
  const browserMicDead = useDeadMic(microphoneTrack?.track?.mediaStreamTrack, debug && micHealth.live);

  // The room is gone: everything ends at that exact moment (this also pushes the journal).
  useEffect(() => {
    const onDisconnected = () => {
      const at = Date.now();
      [audioId, micId, cameraId, displayId, managerId, onlineId].forEach((ref) => witnessRecorder.close(ref.current, { at }));
    };
    room.on(RoomEvent.Disconnected, onDisconnected);
    return () => {
      room.off(RoomEvent.Disconnected, onDisconnected);
    };
  }, [room, audioId, micId, cameraId, displayId, managerId, onlineId]);

  // Tell the managers in the room: every 5 s and on every change. Only proven faults show a badge.
  const displayValue = decided.display?.value ?? "shown";
  const displayReason = decided.display?.value === "hidden" ? decided.display.reason : null;
  const audioValue = decided.audio?.value ?? "unknown";
  const audioReason = decided.audio?.reason ?? null;
  const cameraValue: WitnessCamera = cameraKnown ? camera.value : "unknown";
  const micValue = micTrouble?.value ?? "ok";
  const speakerLabel = devices.speakerLabel;
  // Per manager: whether their video arrives here (contract 2 §E). Changes with the map's contents only.
  const videoMap = media.video;
  // Per manager: whether their microphone audio arrives here (optional `hear` map, same rules).
  const hearMap = media.hear;
  // The witness rows themselves, live, so a manager's counter counts what the server has not received yet
  // with the same rows it will receive (live-rows.ts).
  useEffect(() => {
    if (connectionState !== ConnectionState.Connected) return;
    return broadcastLiveRows(room, (now) => witnessRecorder.liveRows(now));
  }, [room, connectionState]);
  useEffect(() => {
    if (connectionState !== ConnectionState.Connected) return;
    const send = () => {
      try {
        if (!room.localParticipant.permissions?.canPublishData) return;
        const msg: StationWitnessMsg = {
          type: STATION_WITNESS_TYPE,
          v: STATION_WITNESS_VERSION,
          display: displayValue,
          displayReason,
          audio: audioValue,
          audioReason,
          camera: cameraValue,
          mic: micValue,
          speaker: speakerLabel,
          video: videoMap,
          hear: hearMap,
          at: Date.now(),
        };
        // publishData is async in livekit-client v2: a failure rejects, it doesn't throw.
        void quietly(
          room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(msg)), {
            reliable: true,
            topic: STATION_WITNESS_TOPIC,
          }),
        );
      } catch {
        /* never break the call */
      }
    };
    send();
    const timer = setInterval(send, STATION_WITNESS_REPEAT_MS);
    // A manager who just joined shouldn't wait for the next round.
    room.on(RoomEvent.ParticipantConnected, send);
    return () => {
      clearInterval(timer);
      room.off(RoomEvent.ParticipantConnected, send);
    };
  }, [room, connectionState, displayValue, displayReason, audioValue, audioReason, cameraValue, micValue, speakerLabel, videoMap, hearMap]);

  // Live readings for tuning on real hardware: `window.__stationWitness` and the `?debug=1` overlay.
  const micReport = micWanted ? micValue : "off";
  const readRef = useRef<(() => StationWitnessDebug) | null>(null);
  useEffect(() => {
    readRef.current = () => {
      const facts = kit.facts;
      const endpoint = facts ? outputEndpoint(facts.speakers, sinkLabel) : null;
      return {
        online: connected,
        page: { visibility: document.visibilityState, focused: document.hasFocus(), coverage: screenCoverage() },
        kit: kitDebug(kit),
        decisions: {
          display: decided.display && { state: decided.display.value, reason: decided.display.reason },
          audio: decided.audio && { state: decided.audio.value, reason: decided.audio.reason },
          mic: micReport,
          camera: cameraValue,
        },
        sound: { muted: pageMuted, level: pageLevel, output: sinkLabel, endpoint: endpoint?.name ?? null, zeroPeakMs: decided.zeroPeakMs },
        managers: { playing: media.playing, talking: media.talking, each: media.debug.current },
        monitor: readMonitor(),
        devices,
        camera: cameraDiagnostics.current,
        acoustic: acousticRef.current?.status() ?? null,
        browserMicDead: browserMicDead !== null,
        recorder: witnessRecorder.snapshot(),
      };
    };
  }, [connected, kit, decided, micReport, cameraValue, pageMuted, pageLevel, sinkLabel, media, devices, cameraDiagnostics, acousticRef, browserMicDead]);
  const [read] = useState(() => (): StationWitnessDebug => {
    const current = readRef.current;
    if (current) return current();
    return {
      online: false,
      page: { visibility: "visible", focused: true, coverage: null },
      kit: { facts: null, last: null, ageMs: null, failures: 0 },
      decisions: { display: null, audio: null, mic: "ok", camera: "unknown" },
      sound: { muted: false, level: 1, output: null, endpoint: null, zeroPeakMs: 0 },
      managers: { playing: false, talking: false, each: [] },
      monitor: readMonitor(),
      devices: { cameras: null, mics: null, speakers: null, speakerLabel: null, outputs: [] },
      camera: CAMERA_OFF,
      acoustic: null,
      browserMicDead: false,
      recorder: witnessRecorder.snapshot(),
    };
  });

  useEffect(() => {
    try {
      window.__stationWitness = { tuning: speakerTuning, snapshot: read, pushNow: () => witnessRecorder.pushNow() };
    } catch {
      /* ignore */
    }
    return () => {
      try {
        delete window.__stationWitness;
      } catch {
        /* ignore */
      }
    };
  }, [read]);

  return debug ? <DebugOverlay read={read} /> : null;
}

function kitDebug(kit: KitFactsReading): StationWitnessDebug["kit"] {
  return {
    facts: kit.facts,
    last: kit.last,
    ageMs: kit.receivedAt > 0 ? Date.now() - kit.receivedAt : null,
    failures: kit.failures,
  };
}
