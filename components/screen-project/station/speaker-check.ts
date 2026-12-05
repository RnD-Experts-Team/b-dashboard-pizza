/**
 * Station witness — the speaker check ("can the store hear the manager?").
 *
 * Proves that the manager's voice really comes out of the station's speaker
 * into the room, so an OS mute, a muted tab, volume at zero, unplugged or
 * switched-off speakers and headphones are all caught. It plays NOTHING of its
 * own: the test signal is the manager's own voice.
 *
 *   1. The remote audio the page is playing (the managers' microphones) is
 *      also fed, silently, into a measuring node: "what was played".
 *   2. A SECOND, raw capture of the station's microphone (no echo
 *      cancellation, no noise suppression, no gain control: those would erase
 *      the manager's voice from it) feeds the same node: "what was heard".
 *      The published LiveKit mic track is never touched.
 *   3. An AudioWorklet (public/station-witness/speaker-meter.worklet.js) cuts
 *      both into 20 ms frames on the same audio clock and measures their
 *      loudness in a few voice bands.
 *   4. Every 20 s in which the manager spoke enough, the loudness pattern of
 *      what was played is compared with what was heard, a little later (the
 *      sound needs time to leave the speaker and reach the microphone). When
 *      the speaker works the two rise and fall together; when it does not,
 *      they have nothing in common. Steady kitchen noise (ovens, fans) does
 *      not follow the manager's voice, so it does not hide the pattern.
 *
 * It can only tell while a manager is talking, which is exactly the time the
 * report needs: "talking, but unheard".
 *
 * Proof first. A station is only ever reported silent after this very device
 * has clearly heard a manager through its own speaker at least once
 * (remembered in localStorage). Until then a failed check gives no verdict
 * ("uncalibrated"): talking time is not taken away because of a microphone
 * that cannot hear the speaker at all.
 *
 * State rule (as everywhere in the monitoring): two results in a row must agree
 * to change state, and the change is back-dated to the first of them. A result
 * that is neither clearly heard nor clearly silent changes nothing. When the
 * manager muted the station's speaker from the app, `silent` is recorded
 * directly.
 *
 * Must never break the call: every failure is swallowed, and `dispose()`
 * releases the capture and the context.
 */

/* ── Tuning (to be adjusted on real hardware) ──────────────────────────── */

/** Voice bands measured by the worklet, in Hz. */
const BAND_LOW_HZ = 700;
const BAND_MID_HZ = 1_500;
const BAND_HIGH_HZ = 3_000;
const BANDS_HZ = [BAND_LOW_HZ, BAND_MID_HZ, BAND_HIGH_HZ];
/** One comparison covers this much time. */
const WINDOW_SECONDS = 20;
/** ...and needs at least this much manager speech in it. */
const MIN_SPEECH_SECONDS = 6;
/** A frame holds speech when what was played is louder than this (mean power over the bands; −60 dBFS). */
const SPEECH_POWER = 0.000001;
/** The microphone may hear the speaker up to this long after the page played the sound. */
const MAX_LAG_SECONDS = 0.8;
/** How alike the two loudness patterns must be (1 = identical, 0 = unrelated). */
const HEARD_CORRELATION = 0.35;
const SILENT_CORRELATION = 0.12;
/** Slow drifts (longer than this) are removed from both patterns before they are compared. */
const DETREND_SECONDS = 1;

/** Changed live from the console for tuning: `__stationWitness.tuning.heardCorrelation = 0.3`. */
export interface SpeakerTuning {
  heardCorrelation: number;
  silentCorrelation: number;
  minSpeechSeconds: number;
  speechPower: number;
}

export const speakerTuning: SpeakerTuning = {
  heardCorrelation: HEARD_CORRELATION,
  silentCorrelation: SILENT_CORRELATION,
  minSpeechSeconds: MIN_SPEECH_SECONDS,
  speechPower: SPEECH_POWER,
};

/** Below this RMS (−120 dBFS) the microphone delivers nothing at all: nothing can be told. */
const DEAD_CAPTURE_RMS = 0.000001;
/** Housekeeping: resume the context, (re)open the capture, follow the playing tracks. */
const HOUSEKEEPING_MS = 5_000;
/** No frame for this long while everything looks fine = the capture stalled; reopen it. */
const STALL_MS = 4_000;
/** Where "this device has heard a manager through its own speaker" is remembered. */
const CALIBRATION_KEY = "station-speaker-heard";

const WORKLET_URL = "/station-witness/speaker-meter.worklet.js?v=1";
const WORKLET_PROCESSOR = "station-speaker-meter";

const MS_PER_SECOND = 1_000;
const HALF = 0.5;
const METER_INPUTS = 2;
const PLAYED_INPUT = 0;
const HEARD_INPUT = 1;

/* ── Types ─────────────────────────────────────────────────────────────── */

export type AudioVerdictValue = "heard" | "silent";

/** A verdict and the moment it actually began. */
export interface AudioVerdict {
  value: AudioVerdictValue;
  since: number;
}

export type CaptureState = "idle" | "opening" | "ok" | "denied" | "unavailable" | "worklet_failed" | "ended";

export interface SpeakerWindowReport {
  /** Wall clock at the start of the window. */
  at: number;
  /** null: the window says nothing (see `note`). */
  heard: boolean | null;
  /** How alike played and heard were at the best delay (−1…1), and that delay. */
  correlation: number | null;
  lagMs: number | null;
  speechSeconds: number;
  note: string | null;
}

export interface SpeakerStatus {
  context: string;
  sampleRate: number | null;
  capture: CaptureState;
  captureLabel: string | null;
  /** How many remote audio tracks are being compared right now. */
  playing: number;
  appMuted: boolean;
  verdict: AudioVerdictValue | null;
  pending: AudioVerdictValue | null;
  windows: number;
  lastWindow: SpeakerWindowReport | null;
  /** This device has heard a manager through its own speaker at least once. */
  calibrated: boolean;
  /** Why there is no verdict right now (null while checking normally). */
  blockedBy: string | null;
}

export interface SpeakerCheckOptions {
  /** The device the published microphone uses right now (undefined: unknown → default device). */
  getMicDeviceId: () => string | undefined;
  /** The remote audio tracks the page is playing right now (the managers' voices). */
  getPlayedTracks: () => MediaStreamTrack[];
  /** The verdict changed (null: no verdict). */
  onVerdict: (verdict: AudioVerdict | null) => void;
}

export interface SpeakerCheck {
  /** The manager muted the station's speaker from the app (or un-muted it). */
  setAppMuted: (muted: boolean) => void;
  status: () => SpeakerStatus;
  dispose: () => void;
}

/** One frame: the mean power of each band, as played and as heard, and the raw microphone level. */
export interface Frame {
  played: number[];
  heard: number[];
  micRms: number;
}

interface MeterMessage {
  frameSeconds: number;
  bands: number;
  frames: number;
  played: Float32Array;
  heard: Float32Array;
  micRms: Float32Array;
}

interface Capture {
  stream: MediaStream;
  track: MediaStreamTrack;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
  sink: GainNode;
  /** What was asked for (may differ from what the browser opened). */
  requestedDeviceId: string | undefined;
}

/* ── Small helpers ─────────────────────────────────────────────────────── */

/** Waits for a promise and swallows its failure — nothing here may reject unhandled. */
export async function quietly(promise: Promise<unknown> | undefined) {
  try {
    await promise;
  } catch {
    /* never break the call */
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * HALF)] ?? 0;
}

function isMeterMessage(data: unknown): data is MeterMessage {
  if (!data || typeof data !== "object") return false;
  const x = data as Record<string, unknown>;
  return (
    typeof x.frameSeconds === "number" &&
    typeof x.bands === "number" &&
    typeof x.frames === "number" &&
    x.played instanceof Float32Array &&
    x.heard instanceof Float32Array &&
    x.micRms instanceof Float32Array
  );
}

function readCalibrated(): boolean {
  try {
    return window.localStorage.getItem(CALIBRATION_KEY) !== null;
  } catch {
    return false;
  }
}

function saveCalibrated(report: SpeakerWindowReport) {
  try {
    window.localStorage.setItem(
      CALIBRATION_KEY,
      JSON.stringify({ at: Date.now(), correlation: report.correlation, lagMs: report.lagMs }),
    );
  } catch {
    /* storage blocked: proven for this page load only */
  }
}

async function openRawMic(deviceId: string | undefined): Promise<MediaStream | "denied" | null> {
  const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: deviceId ? { ...raw, deviceId: { exact: deviceId } } : raw,
      video: false,
    });
  } catch (err) {
    if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError")) return "denied";
    if (!deviceId) return null;
  }
  // The exact device is gone or busy: the default microphone hears the same room.
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: raw, video: false });
  } catch {
    return null;
  }
}

function stopStream(stream: MediaStream) {
  stream.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      /* ignore */
    }
  });
}

/** The series minus its own moving average: slow drifts gone, the syllable rhythm kept. */
function detrend(series: number[], span: number): number[] {
  const half = Math.max(1, Math.floor(span * HALF));
  const sums = series.reduce<number[]>((acc, value) => [...acc, (acc[acc.length - 1] ?? 0) + value], [0]);
  return series.map((value, i) => {
    const from = Math.max(0, i - half);
    const to = Math.min(series.length, i + half + 1);
    return value - ((sums[to] ?? 0) - (sums[from] ?? 0)) / (to - from);
  });
}

/** Pearson correlation of a[i] with b[i + lag]; null when either side does not vary. */
function correlationAt(a: number[], b: number[], lag: number): number | null {
  const n = a.length - lag;
  if (n <= 1) return null;
  const xs = a.slice(0, n);
  const ys = b.slice(lag, lag + n);
  const meanX = xs.reduce((sum, v) => sum + v, 0) / n;
  const meanY = ys.reduce((sum, v) => sum + v, 0) / n;
  const sums = xs.reduce(
    (acc, x, i) => {
      const dx = x - meanX;
      const dy = (ys[i] ?? 0) - meanY;
      return { xy: acc.xy + dx * dy, xx: acc.xx + dx * dx, yy: acc.yy + dy * dy };
    },
    { xy: 0, xx: 0, yy: 0 },
  );
  if (sums.xx <= 0 || sums.yy <= 0) return null;
  return sums.xy / Math.sqrt(sums.xx * sums.yy);
}

/**
 * Compares what was played with what the microphone heard over one window.
 * For every delay up to `MAX_LAG_SECONDS` the loudness patterns of each band
 * are correlated; the result is the best delay's average over the bands.
 * Pure (exported so it can be checked offline).
 */
export function judgeWindow(
  frames: Frame[],
  frameSeconds: number,
  at: number,
  tuning: SpeakerTuning = speakerTuning,
): SpeakerWindowReport {
  const speechFrames = frames.filter(
    (f) => f.played.reduce((sum, p) => sum + p, 0) / Math.max(1, f.played.length) >= tuning.speechPower,
  ).length;
  const speechSeconds = speechFrames * frameSeconds;
  const nothing = (note: string): SpeakerWindowReport => ({
    at,
    heard: null,
    correlation: null,
    lagMs: null,
    speechSeconds,
    note,
  });
  if (speechSeconds < tuning.minSpeechSeconds) return nothing("not_enough_speech");
  if (median(frames.map((f) => f.micRms)) < DEAD_CAPTURE_RMS) return nothing("dead_microphone");

  const bands = frames[0]?.played.length ?? 0;
  const span = Math.round(DETREND_SECONDS / frameSeconds);
  const series = (pick: (f: Frame) => number[]) =>
    Array.from({ length: bands }, (_, band) => detrend(frames.map((f) => Math.sqrt(Math.max(0, pick(f)[band] ?? 0))), span));
  const played = series((f) => f.played);
  const heard = series((f) => f.heard);

  const maxLag = Math.min(Math.round(MAX_LAG_SECONDS / frameSeconds), Math.floor(frames.length * HALF));
  const best = Array.from({ length: maxLag + 1 }, (_, lag) => {
    const perBand = played
      .map((p, band) => correlationAt(p, heard[band] ?? [], lag))
      .filter((c): c is number => c !== null);
    return { lag, score: perBand.length > 0 ? perBand.reduce((sum, c) => sum + c, 0) / perBand.length : null };
  })
    .filter((x): x is { lag: number; score: number } => x.score !== null)
    .reduce<{ lag: number; score: number } | null>((a, b) => (a === null || b.score > a.score ? b : a), null);
  if (!best) return nothing("flat_signal");

  const clear = best.score >= tuning.heardCorrelation || best.score <= tuning.silentCorrelation;
  return {
    at,
    heard: clear ? best.score >= tuning.heardCorrelation : null,
    correlation: best.score,
    lagMs: Math.round(best.lag * frameSeconds * MS_PER_SECOND),
    speechSeconds,
    note: clear ? null : "unclear",
  };
}

/* ── The engine ────────────────────────────────────────────────────────── */

export function createSpeakerCheck(options: SpeakerCheckOptions): SpeakerCheck {
  let disposed = false;
  let busy = false;
  let ctx: AudioContext | null = null;
  let moduleLoadedFor: AudioContext | null = null;
  let capture: Capture | null = null;
  let captureState: CaptureState = "idle";
  /** The remote tracks feeding the "played" input, by track id. */
  let played = new Map<string, MediaStreamAudioSourceNode>();
  let frames: Frame[] = [];
  let windowStartedAt = 0;
  let lastFrameAt = 0;
  let windows = 0;
  let lastWindow: SpeakerWindowReport | null = null;
  let appMuted = false;
  let verdict: AudioVerdict | null = null;
  let pending: AudioVerdict | null = null;
  let blockedBy: string | null = "starting";
  /** This device has heard a manager through its own speaker: a failed check may now mean "silent". */
  let calibrated = readCalibrated();

  const emit = (next: AudioVerdict | null) => {
    if (next?.value === verdict?.value && next?.since === verdict?.since) return;
    verdict = next;
    try {
      options.onVerdict(next);
    } catch {
      /* never break the call */
    }
  };

  /** The check cannot conclude: no verdict until two results in a row agree again. */
  const withdraw = (reason: string) => {
    blockedBy = reason;
    pending = null;
    if (!appMuted) emit(null);
  };

  const restartWindow = () => {
    frames = [];
    windowStartedAt = 0;
  };

  const dropPlayed = () => {
    played.forEach((source) => {
      try {
        source.disconnect();
      } catch {
        /* ignore */
      }
    });
    played = new Map();
  };

  const closeCapture = (state: CaptureState) => {
    const old = capture;
    capture = null;
    captureState = state;
    restartWindow();
    dropPlayed();
    if (!old) return;
    try {
      old.node.port.onmessage = null;
      old.node.port.postMessage("stop");
      old.source.disconnect();
      old.node.disconnect();
      old.sink.disconnect();
    } catch {
      /* ignore */
    }
    stopStream(old.stream);
  };

  /** Two results in a row must agree; the change is back-dated to the first of them. */
  const settle = (reading: AudioVerdictValue, at: number) => {
    blockedBy = null;
    if (verdict?.value === reading) {
      pending = null;
      return;
    }
    if (pending?.value === reading) {
      const confirmed = pending;
      pending = null;
      emit(confirmed);
      return;
    }
    pending = { value: reading, since: at };
  };

  const applyWindow = (report: SpeakerWindowReport) => {
    // Not enough speech, or neither clearly heard nor clearly silent: nothing changes.
    if (report.heard === null) {
      if (report.note === "dead_microphone") withdraw(report.note);
      return;
    }
    if (report.heard) {
      if (!calibrated) {
        calibrated = true;
        saveCalibrated(report);
      }
      settle("heard", report.at);
      return;
    }
    // The manager spoke and the microphone heard none of it. On a device that
    // never heard a manager this proves nothing: its microphone may not hear the speaker at all.
    if (!calibrated) {
      withdraw("uncalibrated");
      return;
    }
    settle("silent", report.at);
  };

  /** Runs for every batch of frames from the meter (two per second). */
  const onMessage = (message: MeterMessage) => {
    if (disposed || !ctx || !capture) return;
    lastFrameAt = Date.now();
    if (appMuted || ctx.state !== "running" || capture.track.muted || played.size === 0) {
      restartWindow();
      return;
    }
    if (windowStartedAt === 0) windowStartedAt = Date.now() - message.frames * message.frameSeconds * MS_PER_SECOND;
    const batch = Array.from({ length: message.frames }, (_, i): Frame => {
      const from = i * message.bands;
      return {
        played: Array.from(message.played.subarray(from, from + message.bands)),
        heard: Array.from(message.heard.subarray(from, from + message.bands)),
        micRms: message.micRms[i] ?? 0,
      };
    });
    frames = [...frames, ...batch];
    if (frames.length * message.frameSeconds < WINDOW_SECONDS) return;

    const report = judgeWindow(frames, message.frameSeconds, windowStartedAt);
    restartWindow();
    windows += 1;
    lastWindow = report;
    applyWindow(report);
  };

  const loadWorklet = async (context: AudioContext): Promise<boolean> => {
    if (moduleLoadedFor === context) return true;
    try {
      await context.audioWorklet.addModule(WORKLET_URL);
      moduleLoadedFor = context;
      return true;
    } catch {
      return false; // tried again on the next housekeeping round
    }
  };

  const openCapture = async (context: AudioContext, deviceId: string | undefined) => {
    captureState = "opening";
    const stream = await openRawMic(deviceId);
    if (stream === "denied" || stream === null) {
      captureState = stream === "denied" ? "denied" : "unavailable";
      return;
    }
    const [track] = stream.getAudioTracks();
    const refuse = (state: CaptureState) => {
      stopStream(stream);
      captureState = state;
    };
    if (!track) return refuse("unavailable");
    if (!(await loadWorklet(context))) return refuse("worklet_failed");
    // Unmounted, or the context was replaced, while the microphone was opening.
    if (disposed || ctx !== context) return refuse("idle");
    const node = new AudioWorkletNode(context, WORKLET_PROCESSOR, {
      numberOfInputs: METER_INPUTS,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: "explicit",
      processorOptions: { bands: BANDS_HZ },
    });
    // The meter writes nothing to its output; the silent path to the destination
    // only makes sure the browser keeps pulling audio through it.
    const sink = context.createGain();
    sink.gain.value = 0;
    const source = context.createMediaStreamSource(stream);
    source.connect(node, 0, HEARD_INPUT);
    node.connect(sink);
    sink.connect(context.destination);
    node.port.onmessage = (event: MessageEvent<unknown>) => {
      try {
        if (isMeterMessage(event.data)) onMessage(event.data);
      } catch {
        /* never break the call */
      }
    };
    track.addEventListener("ended", () => {
      if (capture?.track === track) closeCapture("ended");
    });
    capture = { stream, track, source, node, sink, requestedDeviceId: deviceId };
    captureState = "ok";
    lastFrameAt = Date.now();
  };

  /** Feeds every remote audio track the page is playing into the meter, and drops the ones that ended. */
  const followPlayed = (context: AudioContext, current: Capture) => {
    const wanted = new Map(
      options
        .getPlayedTracks()
        .filter((track) => track.readyState === "live")
        .map((track) => [track.id, track] as const),
    );
    const before = played.size;
    played.forEach((source, id) => {
      if (wanted.has(id)) return;
      try {
        source.disconnect();
      } catch {
        /* ignore */
      }
      played.delete(id);
    });
    wanted.forEach((track, id) => {
      if (played.has(id)) return;
      try {
        const source = context.createMediaStreamSource(new MediaStream([track]));
        source.connect(current.node, 0, PLAYED_INPUT);
        played.set(id, source);
      } catch {
        /* tried again on the next housekeeping round */
      }
    });
    // A different set of voices: the window in progress mixes two situations.
    if (played.size !== before) restartWindow();
  };

  /** Every few seconds: keep the context running, the capture open and the played tracks connected. */
  const housekeeping = async () => {
    if (disposed || busy) return;
    busy = true;
    try {
      if (!ctx || ctx.state === "closed") {
        closeCapture("idle");
        ctx = new AudioContext();
      }
      const context = ctx;
      // Never awaited: without an autoplay permission resume() stays pending forever.
      if (context.state !== "running") void quietly(context.resume());

      const wantedDevice = options.getMicDeviceId();
      const deviceChanged = !!capture && wantedDevice !== undefined && wantedDevice !== capture.requestedDeviceId;
      const stalled = !!capture && context.state === "running" && Date.now() - lastFrameAt > STALL_MS;
      if (deviceChanged || stalled) closeCapture("idle");
      if (!capture) await openCapture(context, wantedDevice);

      if (disposed) return;
      if (capture) followPlayed(context, capture);
      if (context.state !== "running") withdraw(`context_${context.state}`);
      else if (!capture) withdraw(`capture_${captureState}`);
      else if (blockedBy?.startsWith("context_") || blockedBy?.startsWith("capture_") || blockedBy === "starting") {
        blockedBy = verdict ? null : "waiting_for_speech";
      }
    } catch {
      withdraw("error");
    } finally {
      busy = false;
    }
  };

  const timer = setInterval(() => void housekeeping(), HOUSEKEEPING_MS);
  void housekeeping();

  return {
    setAppMuted(muted) {
      if (disposed || muted === appMuted) return;
      appMuted = muted;
      pending = null;
      restartWindow();
      // Muted from the app: silent, from this moment. Un-muted: the check decides again.
      emit(muted ? { value: "silent", since: Date.now() } : null);
    },

    status() {
      return {
        context: ctx?.state ?? "none",
        sampleRate: ctx?.sampleRate ?? null,
        capture: captureState,
        captureLabel: capture?.track.label ?? null,
        playing: played.size,
        appMuted,
        verdict: verdict?.value ?? null,
        pending: pending?.value ?? null,
        windows,
        lastWindow,
        calibrated,
        blockedBy: appMuted ? "app_muted" : blockedBy,
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      clearInterval(timer);
      closeCapture("idle");
      const context = ctx;
      ctx = null;
      void quietly(context?.close());
    },
  };
}
