"use client";

/**
 * Station witness — unplugged or dead devices.
 *
 *  - `useDeviceCensus`  how many cameras / microphones / speakers the browser lists,
 *                       and the default speaker's name.
 *  - `useTrackHealth`   is the station's published camera / microphone track alive?
 *                       "missing" = no live track for more than 10 s (or no such
 *                       device at all), back-dated to when it vanished. While
 *                       missing, it tries every 15 s to bring the track back on
 *                       any device that is left.
 *  - `useDeadMic`       the published microphone reads no signal at all for 20 s
 *                       (same rule and thresholds as the manager probe). `?debug=1`
 *                       only: "dead" is now decided from the kit's facts (decisions.ts).
 *
 * The recovery loop is the only place the witness touches the station's tracks,
 * and only when one is already gone. Every failure is swallowed.
 */

import { useEffect, useRef, useState } from "react";
import { RoomEvent, Track, type Room } from "livekit-client";
import { quietly } from "./speaker-check";

/** No live track for this long while connected = the device is missing. */
const MISSING_AFTER_MS = 10_000;
/** While missing, try to bring the track back at this pace. */
const RECOVER_EVERY_MS = 15_000;
const HEALTH_POLL_MS = 2_000;
const CENSUS_POLL_MS = 10_000;

/** Dead mic = no signal at all (≈ -70 dBFS) for this long — muted at the device or unplugged inside. */
const MIC_SAMPLE_MS = 1_000;
const DEAD_MIC_RMS = 0.0003;
const DEAD_MIC_AFTER_MS = 20_000;
const MIC_FFT_SIZE = 2048;

/** A state and the moment it actually started. */
export interface Since {
  since: number;
}

export interface DeviceCensus {
  /** null until the browser has answered. */
  cameras: number | null;
  mics: number | null;
  speakers: number | null;
  /** The default output's name (null: none, or the browser hides it). */
  speakerLabel: string | null;
  /** Every output's id and name, to name the output the page chose. */
  outputs: { deviceId: string; label: string }[];
}

const UNKNOWN_CENSUS: DeviceCensus = { cameras: null, mics: null, speakers: null, speakerLabel: null, outputs: [] };

type HealthSource = Track.Source.Camera | Track.Source.Microphone;

async function takeCensus(): Promise<DeviceCensus> {
  try {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.deviceId !== "");
    const outputs = devices.filter((d) => d.kind === "audiooutput");
    const speaker = outputs.find((d) => d.deviceId === "default") ?? outputs[0];
    return {
      cameras: devices.filter((d) => d.kind === "videoinput").length,
      mics: devices.filter((d) => d.kind === "audioinput").length,
      speakers: outputs.length,
      speakerLabel: speaker?.label || null,
      outputs: outputs.map((d) => ({ deviceId: d.deviceId, label: d.label })),
    };
  } catch {
    return UNKNOWN_CENSUS;
  }
}

function sameCensus(a: DeviceCensus, b: DeviceCensus): boolean {
  return (
    a.cameras === b.cameras &&
    a.mics === b.mics &&
    a.speakers === b.speakers &&
    a.speakerLabel === b.speakerLabel &&
    JSON.stringify(a.outputs) === JSON.stringify(b.outputs)
  );
}

/** The devices the browser lists, refreshed on `devicechange` and every 10 s. */
export function useDeviceCensus(): DeviceCensus {
  const [census, setCensus] = useState<DeviceCensus>(UNKNOWN_CENSUS);

  useEffect(() => {
    let disposed = false;
    const refresh = async () => {
      const next = await takeCensus();
      if (!disposed) setCensus((prev) => (sameCensus(prev, next) ? prev : next));
    };
    const onChange = () => void refresh();
    onChange();
    const timer = setInterval(onChange, CENSUS_POLL_MS);
    try {
      navigator.mediaDevices.addEventListener("devicechange", onChange);
    } catch {
      /* no mediaDevices here: the poll simply keeps answering "unknown" */
    }
    return () => {
      disposed = true;
      clearInterval(timer);
      try {
        navigator.mediaDevices.removeEventListener("devicechange", onChange);
      } catch {
        /* ignore */
      }
    };
  }, []);

  return census;
}

function isLive(room: Room, source: HealthSource): boolean {
  try {
    const pub = room.localParticipant.getTrackPublication(source);
    return !!pub?.track && !pub.isMuted && pub.track.mediaStreamTrack.readyState === "live";
  } catch {
    return false;
  }
}

/**
 * The station's own camera right now, for the kit's page-health guard: published, its
 * MediaStreamTrack "live", not muted (no frames) and enabled, and the publication not muted.
 */
export function cameraLiveNow(room: Room): boolean {
  try {
    const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
    const track = pub?.track?.mediaStreamTrack;
    return !!pub && !!track && !pub.isMuted && track.readyState === "live" && !track.muted && track.enabled;
  } catch {
    return false;
  }
}

/** Brings the track back: first on the device it had, then on the first device of that kind that is left. */
async function recover(room: Room, source: HealthSource) {
  const local = room.localParticipant;
  const isCamera = source === Track.Source.Camera;
  const enable = (on: boolean) => (isCamera ? local.setCameraEnabled(on) : local.setMicrophoneEnabled(on));
  try {
    const stale = local.getTrackPublication(source)?.track;
    // An ended track still counts as "enabled": switch it off first so enabling captures again.
    if (stale && stale.mediaStreamTrack.readyState !== "live") await enable(false);
    await enable(true);
  } catch {
    /* that device is gone: try another one below */
  }
  if (isLive(room, source)) return;
  try {
    const kind = isCamera ? "videoinput" : "audioinput";
    const devices = await navigator.mediaDevices.enumerateDevices();
    const first = devices.find((d) => d.kind === kind && d.deviceId !== "");
    if (!first) return;
    await room.switchActiveDevice(kind, first.deviceId);
    await enable(true);
  } catch {
    /* nothing left to capture from: tried again in 15 s */
  }
}

export interface TrackHealth {
  live: boolean;
  /** When the track (last) came alive; 0 while it is not. */
  liveSince: number;
  /** Set while the device is missing: when it vanished. */
  missing: Since | null;
}

const HEALTH_IDLE: TrackHealth = { live: false, liveSince: 0, missing: null };

/**
 * Watches the station's own published camera or microphone while `enabled`
 * (connected, and the manager did not switch it off). `deviceCount` 0 means the
 * browser lists no such device at all: missing at once, no 10 s wait.
 */
export function useTrackHealth(room: Room, source: HealthSource, enabled: boolean, deviceCount: number | null): TrackHealth {
  const [health, setHealth] = useState<TrackHealth>(HEALTH_IDLE);
  const countRef = useRef(deviceCount);
  useEffect(() => {
    countRef.current = deviceCount;
  }, [deviceCount]);

  useEffect(() => {
    if (!enabled) return;
    let goneSince: number | null = null;
    let lastRecoverAt = 0;
    const check = () => {
      try {
        const now = Date.now();
        const live = isLive(room, source);
        goneSince = live ? null : (goneSince ?? now);
        const since = goneSince;
        const missing = since !== null && (countRef.current === 0 || now - since > MISSING_AFTER_MS);
        setHealth((prev) =>
          prev.live === live && (prev.missing?.since ?? null) === (missing ? since : null)
            ? prev
            : { live, liveSince: live ? now : 0, missing: missing && since !== null ? { since } : null },
        );
        if (missing && now - lastRecoverAt >= RECOVER_EVERY_MS) {
          lastRecoverAt = now;
          void recover(room, source);
        }
      } catch {
        /* never break the call */
      }
    };
    check();
    const timer = setInterval(check, HEALTH_POLL_MS);
    const events = [
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.MediaDevicesChanged,
    ] as const;
    events.forEach((event) => room.on(event, check));
    return () => {
      clearInterval(timer);
      events.forEach((event) => room.off(event, check));
      setHealth(HEALTH_IDLE);
    };
  }, [room, source, enabled]);

  return health;
}

/**
 * Watches the published microphone for a "dead" signal: no sound at all for 20 s.
 * Returns when the silence began, or null while the mic is fine (or can't be read).
 */
export function useDeadMic(track: MediaStreamTrack | undefined, enabled: boolean): Since | null {
  const [dead, setDead] = useState<Since | null>(null);

  useEffect(() => {
    if (!enabled || !track) return;
    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let silentSince: number | null = null;
    let isDead = false;
    const buf = new Float32Array(MIC_FFT_SIZE);

    try {
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(new MediaStream([track]));
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = MIC_FFT_SIZE;
      source.connect(analyser);
    } catch {
      analyser = null;
    }

    const sample = () => {
      // A suspended context reads silence — no verdict rather than a false "dead".
      if (!analyser || !audioCtx) return;
      if (audioCtx.state !== "running") {
        void quietly(audioCtx.resume());
        silentSince = null;
        return;
      }
      analyser.getFloatTimeDomainData(buf);
      const rms = Math.sqrt(buf.reduce((sum, v) => sum + v * v, 0) / buf.length);
      const now = Date.now();
      if (rms >= DEAD_MIC_RMS) {
        silentSince = null;
        if (isDead) setDead(null);
        isDead = false;
        return;
      }
      silentSince ??= now;
      if (!isDead && now - silentSince >= DEAD_MIC_AFTER_MS) {
        isDead = true;
        setDead({ since: silentSince });
      }
    };

    const timer = setInterval(() => {
      try {
        sample();
      } catch {
        /* never break the call */
      }
    }, MIC_SAMPLE_MS);

    return () => {
      clearInterval(timer);
      void quietly(audioCtx?.close());
      setDead(null);
    };
  }, [track, enabled]);

  return dead;
}
