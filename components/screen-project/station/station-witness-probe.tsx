"use client";

/**
 * The station as a witness (see lib/station-witness and the shared contract).
 *
 * Rendered inside the station tile's <LiveKitRoom>, only by the secret-link
 * station page and only for standard stations. It records, and reports
 * straight to ScreensPizza:
 *  - online    connected to the station's room (Reconnecting keeps it open)
 *  - display   shown | hidden: the page is visible, focused, covers the screen and
 *              the monitor is still there (monitor.ts)
 *  - camera    ok | covered | missing: the station's own camera (dark / flat frame;
 *              missing = unplugged or no live track)
 *  - mic       missing | dead: only trouble is recorded (device-health.ts)
 *  - audio     heard | silent: the speaker check (speaker-check.ts); silent at once
 *              when the PC has no audio output at all
 * and it tells the managers in the room the same thing every 5 s over the
 * `station-witness` data message.
 *
 * It only READS the room and the station's own tracks, with one exception: when
 * the camera or microphone track is gone it tries every 15 s to bring it back
 * (device-health.ts). Every failure is swallowed, so it cannot affect the call.
 * The microphone it opens for the speaker check is a second, raw capture that
 * stays on this PC.
 */

import { useEffect, useRef, useState } from "react";
import { useConnectionState, useLocalParticipant, useRemoteParticipants, useRoomContext } from "@livekit/components-react";
import { ConnectionState, RoomEvent, Track, type Room } from "livekit-client";
import { witnessRecorder, type WitnessKind, type WitnessState } from "@/lib/station-witness/recorder";
import {
  createSpeakerCheck,
  speakerTuning,
  quietly,
  type AudioVerdict,
  type SpeakerCheck,
  type SpeakerStatus,
  type SpeakerWindowReport,
} from "./speaker-check";
import { useDeadMic, useDeviceCensus, useTrackHealth, type DeviceCensus } from "./device-health";
import { readMonitor, startMonitorWatch, subscribeMonitor, type MonitorReading } from "./monitor";
import {
  STATION_WITNESS_REPEAT_MS,
  STATION_WITNESS_TOPIC,
  STATION_WITNESS_TYPE,
  STATION_WITNESS_VERSION,
  type StationWitnessMsg,
  type WitnessCamera,
  type WitnessDisplay,
  type WitnessDisplayReason,
} from "./witness-message";

export interface StationWitnessProbeProps {
  /** The secret from the station's URL. */
  linkKey: string;
  /** This device's secret (localStorage `station-device-secret`). */
  device: string;
  /** The manager muted the station's speaker from the app (level 0, or audio disabled). */
  speakerMuted: boolean;
  /** false: the manager switched the station's microphone / camera off on purpose (not "missing"). */
  micWanted?: boolean;
  cameraWanted?: boolean;
  /** `?debug=1`: show the live readings as a small overlay. */
  debug?: boolean;
}

/* ── Display ───────────────────────────────────────────────────────────── */

/** `document.hasFocus()` has no event for every case, so it is also polled. */
const DISPLAY_POLL_MS = 2_000;
/** The window must cover at least this share of the screen (outer size vs screen size). */
const MIN_SCREEN_COVERAGE = 0.9;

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

/** A state and the moment it actually started. */
interface Timed<T> {
  value: T;
  since: number;
}

interface DisplayReading extends Timed<WitnessDisplay> {
  reason: WitnessDisplayReason | null;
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

/** What `window.__stationWitness.snapshot()` returns: the live readings, for tuning on real hardware. */
export interface StationWitnessDebug {
  online: boolean;
  display: { state: WitnessDisplay; reason: WitnessDisplayReason | null; coverage: number | null };
  monitor: MonitorReading;
  devices: DeviceCensus;
  camera: CameraDiagnostics & { report: WitnessCamera };
  mic: "ok" | "missing" | "dead" | "off";
  audio: SpeakerStatus | null;
  recorder: ReturnType<typeof witnessRecorder.snapshot>;
}

declare global {
  interface Window {
    __stationWitness?: {
      /** Live-editable thresholds of the speaker check. */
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

/**
 * Shown = the monitor is there AND the page is visible AND focused AND covering
 * the screen. The first reason that fails is reported.
 */
function readDisplay(): { value: WitnessDisplay; reason: WitnessDisplayReason | null } {
  try {
    if (readMonitor().noMonitor) return { value: "hidden", reason: "no_monitor" };
    if (document.visibilityState !== "visible") return { value: "hidden", reason: "tab_hidden" };
    if (!document.hasFocus()) return { value: "hidden", reason: "unfocused" };
    const coverage = screenCoverage();
    if (coverage !== null && coverage < MIN_SCREEN_COVERAGE) return { value: "hidden", reason: "windowed" };
    return { value: "shown", reason: null };
  } catch {
    return { value: "shown", reason: null }; // can't tell: never a false accusation
  }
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

/* ── Hooks ─────────────────────────────────────────────────────────────── */

/** A debug overlay line is keyed by its first words (its label). */
const DEBUG_KEY_WORDS = 2;
/** A manager's LiveKit identity (shared by a store's managers; the user id is in the token's attributes). */
const MANAGER_IDENTITY_PREFIX = "supervisor:";
/**
 * A user id as the manager's token carries it: digits only.
 * Matches "42" and "1007". Rejects "", "4a" and "-1".
 * Tester: https://regex101.com/?regex=%5E%5Cd%2B%24
 */
const USER_ID_PATTERN = /^\d+$/;

/**
 * The manager connected to this station, as a witness state (their user id) and the moment
 * they were first seen. Null with no manager in the room, or one whose token carries no user
 * id (a dashboard page opened before the update).
 */
function useConnectedManager(): Timed<WitnessState> | null {
  const participants = useRemoteParticipants();
  const userId =
    participants
      .filter((participant) => participant.identity.startsWith(MANAGER_IDENTITY_PREFIX))
      .map((participant) => participant.attributes?.user_id ?? "")
      .find((id) => USER_ID_PATTERN.test(id)) ?? null;
  const [manager, setManager] = useState<Timed<WitnessState> | null>(null);

  useEffect(() => {
    // On the next tick: the moment is read outside render, and state is set from a callback.
    const timer = setTimeout(() => {
      setManager(userId === null ? null : { value: userId as `${number}`, since: Date.now() });
    }, 0);
    return () => clearTimeout(timer);
  }, [userId]);

  return manager;
}

/**
 * Keeps one witness segment open while `active`. A change of `state` doesn't
 * reopen it from "now": the segment is cut at `state.since`, when the new state
 * really began, and continues from there. With `backdate`, the segment also
 * OPENS at `state.since` (a verdict confirmed by a second reading began at the first).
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

/** Is the station page really on screen? Exact at every event, plus a poll for focus. */
function useDisplayState(): DisplayReading {
  const [state, setState] = useState<DisplayReading>(() => ({ value: "shown", reason: null, since: 0 }));

  useEffect(() => {
    const check = () => {
      const now = readDisplay();
      setState((prev) => {
        if (prev.value === now.value && prev.reason === now.reason) return prev;
        // Only the reason changed (e.g. unfocused → tab hidden): the state began earlier.
        return { ...now, since: prev.value === now.value ? prev.since : Date.now() };
      });
    };
    check();
    void quietly(startMonitorWatch());
    const unsubscribeMonitor = subscribeMonitor(check);
    const timer = setInterval(check, DISPLAY_POLL_MS);
    document.addEventListener("visibilitychange", check);
    document.addEventListener("fullscreenchange", check);
    window.addEventListener("focus", check);
    window.addEventListener("blur", check);
    window.addEventListener("resize", check);
    return () => {
      clearInterval(timer);
      unsubscribeMonitor();
      document.removeEventListener("visibilitychange", check);
      document.removeEventListener("fullscreenchange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("blur", check);
      window.removeEventListener("resize", check);
    };
  }, []);

  return state;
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

/** Runs the speaker check while `enabled`; null = no verdict. */
function useAudioVerdict(
  room: Room,
  enabled: boolean,
  speakerMuted: boolean,
): { verdict: AudioVerdict | null; engineRef: React.RefObject<SpeakerCheck | null> } {
  const [verdict, setVerdict] = useState<AudioVerdict | null>(null);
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
        onVerdict: setVerdict,
      });
      engine.setAppMuted(mutedRef.current);
    } catch {
      engine = null; // no Web Audio here: no verdict, the call is untouched
    }
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      try {
        engine?.dispose();
      } catch {
        /* ignore */
      }
      setVerdict(null);
    };
  }, [room, enabled]);

  return { verdict, engineRef };
}

/* ── Debug overlay (`?debug=1`) ────────────────────────────────────────── */

function fmt(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(DEBUG_DECIMALS) : "–";
}

function windowVerdict(report: SpeakerWindowReport): string {
  if (report.heard === null) return `no result (${report.note})`;
  return report.heard ? "HEARD" : "not heard";
}

function debugLines(d: StationWitnessDebug): string[] {
  const last = d.audio?.lastWindow;
  return [
    `online ${d.online ? "yes" : "no"} · display ${d.display.state}${d.display.reason ? ` (${d.display.reason})` : ""} · covers ${fmt(d.display.coverage)}`,
    `monitor ${d.monitor.noMonitor ? `GONE (${d.monitor.why})` : "ok"} · api ${d.monitor.api} · screens ${d.monitor.screens ?? "–"} · now "${d.monitor.current.label ?? "–"}" ${d.monitor.current.width}x${d.monitor.current.height} · first "${d.monitor.remembered?.label ?? "–"}" ${d.monitor.remembered?.width ?? "–"}x${d.monitor.remembered?.height ?? "–"}`,
    `devices cameras ${d.devices.cameras ?? "–"} · mics ${d.devices.mics ?? "–"} · speakers ${d.devices.speakers ?? "–"} · speaker "${d.devices.speakerLabel ?? "–"}" · mic ${d.mic}`,
    `camera ${d.camera.report} · luma ${fmt(d.camera.mean)} · spread ${fmt(d.camera.stddev)}${d.camera.pending ? ` · pending ${d.camera.pending}` : ""}`,
    `audio ${d.audio?.verdict ?? "unknown"}${d.audio?.pending ? ` · pending ${d.audio.pending}` : ""}${d.audio?.blockedBy ? ` · ${d.audio.blockedBy}` : ""}`,
    `context ${d.audio?.context ?? "none"} @ ${d.audio?.sampleRate ?? "–"} Hz · capture ${d.audio?.capture ?? "none"} · playing ${d.audio?.playing ?? 0} voices · windows ${d.audio?.windows ?? 0}`,
    `check mic ${d.audio?.captureLabel ?? "–"} · ${d.audio?.calibrated ? "heard a manager before on this device" : "never heard a manager on this device"}`,
    `heard at ${speakerTuning.heardCorrelation} · silent at ${speakerTuning.silentCorrelation} · needs ${speakerTuning.minSpeechSeconds} s of speech`,
    last
      ? `last window ${windowVerdict(last)} · alike ${fmt(last.correlation)} · delay ${last.lagMs ?? "–"} ms · speech ${fmt(last.speechSeconds)} s`
      : "last window –",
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

/** The mic segment's state — only trouble: missing wins over dead; null while fine. */
function micTroubleOf(
  missing: { since: number } | null,
  dead: { since: number } | null,
): Timed<"missing" | "dead"> | null {
  if (missing) return { value: "missing", since: missing.since };
  return dead ? { value: "dead", since: dead.since } : null;
}

export function StationWitnessProbe({
  linkKey,
  device,
  speakerMuted,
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

  // Which manager is connected: every other segment is filed under them by the backend.
  const manager = useConnectedManager();
  const managerId = useWitnessSegment(connected && manager !== null, "manager", manager);

  const display = useDisplayState();
  const displayId = useWitnessSegment(connected, "display", display);

  const devices = useDeviceCensus();

  // Camera: missing (unplugged / no live track), else covered or ok.
  const cameraHealth = useTrackHealth(room, Track.Source.Camera, connected && cameraWanted, devices.cameras);
  const { state: covered, diagnostics: cameraDiagnostics } = useCameraState(
    cameraTrack?.track?.mediaStreamTrack,
    cameraHealth.live,
  );
  const cameraKnown = cameraHealth.live || cameraHealth.missing !== null;
  const camera = cameraStateOf(cameraHealth.missing, cameraHealth.liveSince, covered);
  // Switched off by a manager: recorded as "off" (the report does not count it as present time
  // for them, and who did it is in the control log), never as unplugged.
  const cameraOff = useSwitchedOff(connected && !cameraWanted);
  const cameraId = useWitnessSegment(cameraOff !== null || cameraKnown, "camera", cameraOff ?? (cameraKnown ? camera : null));

  // Microphone: only trouble is recorded.
  const micHealth = useTrackHealth(room, Track.Source.Microphone, connected && micWanted, devices.mics);
  const micDead = useDeadMic(microphoneTrack?.track?.mediaStreamTrack, micHealth.live);
  const micTrouble = micTroubleOf(micHealth.missing, micDead);
  const micOff = useSwitchedOff(connected && !micWanted);
  const micId = useWitnessSegment(micOff !== null || micTrouble !== null, "mic", micOff ?? micTrouble, true);

  // No audio output device at all: silent at once, like a speaker muted from the app.
  const noSpeaker = devices.speakers === 0 && (devices.mics ?? 0) + (devices.cameras ?? 0) > 0;
  const { verdict: audio, engineRef } = useAudioVerdict(room, connected, speakerMuted || noSpeaker);
  const audioId = useWitnessSegment(connected && audio !== null, "audio", audio, true);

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

  // Tell the managers in the room: every 5 s and on every change.
  const displayValue = display.value;
  const displayReason = display.reason;
  const audioValue = audio?.value ?? "unknown";
  const cameraValue: WitnessCamera = cameraKnown ? camera.value : "unknown";
  const micValue = micTrouble?.value ?? "ok";
  const speakerLabel = devices.speakerLabel;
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
          camera: cameraValue,
          mic: micValue,
          speaker: speakerLabel,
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
  }, [room, connectionState, displayValue, displayReason, audioValue, cameraValue, micValue, speakerLabel]);

  // Live readings for tuning on real hardware: `window.__stationWitness`.
  const micReport = micWanted ? micValue : "off";
  const readRef = useRef<(() => StationWitnessDebug) | null>(null);
  useEffect(() => {
    readRef.current = () => ({
      online: connected,
      display: { state: displayValue, reason: displayReason, coverage: screenCoverage() },
      monitor: readMonitor(),
      devices,
      camera: { ...cameraDiagnostics.current, report: cameraValue },
      mic: micReport,
      audio: engineRef.current?.status() ?? null,
      recorder: witnessRecorder.snapshot(),
    });
  }, [connected, displayValue, displayReason, devices, cameraValue, micReport, cameraDiagnostics, engineRef]);
  const [read] = useState(() => (): StationWitnessDebug => {
    const current = readRef.current;
    if (current) return current();
    return {
      online: false,
      display: { state: "shown", reason: null, coverage: null },
      monitor: readMonitor(),
      devices: { cameras: null, mics: null, speakers: null, speakerLabel: null },
      camera: { ...CAMERA_OFF, report: "unknown" },
      mic: "ok",
      audio: null,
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
