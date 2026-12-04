/**
 * Station witness — the acoustic check ("is the speaker really audible?").
 *
 * Proves that sound from this page comes out of the speaker into the room, so
 * an OS mute, a muted tab, volume at zero, unplugged speakers and headphones
 * are all caught:
 *
 *   1. Every 30 s a short pilot burst (two high tones together) is played
 *      through a dedicated AudioContext → destination: the same tab + OS output
 *      path the manager's voice takes.
 *   2. A SECOND, raw capture of the microphone (no echo cancellation, no noise
 *      suppression, no gain control: those would erase the pilot) listens to
 *      the room. The published LiveKit mic track is never touched.
 *   3. An AudioWorklet (public/station-witness/pilot-meter.worklet.js) measures
 *      the power of the pilot tones block by block, stamped with the audio
 *      clock of the SAME context that plays the burst. The burst is "heard"
 *      when both tones rise well above what they were just before it.
 *
 * Everything is driven by the worklet's block messages, not by timers, so it
 * keeps working when the page is hidden and timers are throttled.
 *
 * State rule (as everywhere in the monitoring): two results in a row must agree
 * to change state, and the change is back-dated to the first of them. There is
 * no verdict while the check cannot run (context suspended, no raw capture,
 * dead microphone). When the manager muted the station's speaker from the app,
 * `silent` is recorded directly and no burst is played.
 *
 * Must never break the call: every failure is swallowed, and `dispose()`
 * releases the capture and the context.
 */

/* ── Tuning (to be adjusted on real hardware) ──────────────────────────── */

/** The two pilot tones, in Hz. High enough to be inaudible to most adults. */
const PILOT_FREQ_A_HZ = 17_000;
const PILOT_FREQ_B_HZ = 18_000;
/** Linear gain of EACH tone at the context's output (0.1 = −20 dBFS). */
const PILOT_GAIN = 0.1;
/** A tone is "heard" when it rises at least this much over its level just before the burst. */
const PILOT_MIN_RISE_DB = 10;

/** Changed live from the console for tuning: `__stationWitness.tuning.minRiseDb = 8`. */
export interface PilotTuning {
  frequencies: [number, number];
  gain: number;
  minRiseDb: number;
}

export const pilotTuning: PilotTuning = {
  frequencies: [PILOT_FREQ_A_HZ, PILOT_FREQ_B_HZ],
  gain: PILOT_GAIN,
  minRiseDb: PILOT_MIN_RISE_DB,
};

/** How long the burst lasts, with a fade at each end so it doesn't click. */
const BURST_SECONDS = 0.4;
const BURST_FADE_SECONDS = 0.02;
/** The burst is scheduled this far ahead on the audio clock. */
const BURST_LEAD_SECONDS = 0.15;
/** Oscillators are stopped this long after the fade-out ended. */
const BURST_STOP_MARGIN_SECONDS = 0.05;
/** Normal pace, and the pace while a result is waiting for its confirmation (or there is no verdict yet). */
const BURST_INTERVAL_MS = 30_000;
const BURST_RECHECK_MS = 5_000;

/** The "before" level: the blocks inside this window just before the burst. */
const PRE_WINDOW_SECONDS = 0.45;
/** The burst is looked for from its start until this long after its end (output + input latency). */
const SEARCH_TAIL_SECONDS = 0.8;
/** The tones must hold for this many blocks in a row (5 × 43 ms ≈ 213 ms) — a clank doesn't. */
const HOLD_BLOCKS = 5;
const MIN_PRE_BLOCKS = 5;
/** Fewer blocks than this share of what the search window should hold = audio was dropped. */
const MIN_SEARCH_SHARE = 0.8;
/** Below this RMS (−120 dBFS) the microphone delivers nothing at all: nothing can be told. */
const DEAD_CAPTURE_RMS = 0.000001;
/** Powers are floored here (−140 dBFS) so a digital-silence floor can't divide by zero. */
const POWER_FLOOR = 1e-14;
/** After this many checks in a row that could not conclude, the verdict is withdrawn. */
const MAX_INCONCLUSIVE = 2;

const CONTEXT_SAMPLE_RATE = 48_000;
const METER_BLOCK_SIZE = 2048;
const RING_BLOCKS = 256;
/** A capture that can't carry the pilot (e.g. a 16 kHz headset mic) is not used. */
const MIN_CAPTURE_SAMPLE_RATE = 40_000;
/** Housekeeping: resume the context, (re)open the capture, follow device changes. */
const HOUSEKEEPING_MS = 5_000;
/** No block for this long while everything looks fine = the capture stalled; reopen it. */
const STALL_MS = 4_000;

const WORKLET_URL = "/station-witness/pilot-meter.worklet.js?v=1";
const WORKLET_PROCESSOR = "station-pilot-meter";

const MS_PER_SECOND = 1_000;
const DB_PER_POWER_DECADE = 10;
const HALF = 0.5;

/* ── Types ─────────────────────────────────────────────────────────────── */

export type AudioVerdictValue = "heard" | "silent";

/** A verdict and the moment it actually began. */
export interface AudioVerdict {
  value: AudioVerdictValue;
  since: number;
}

export type CaptureState =
  | "idle"
  | "opening"
  | "ok"
  | "denied"
  | "unavailable"
  | "low_sample_rate"
  | "worklet_failed"
  | "ended";

export interface PilotBurstReport {
  at: number;
  /** null: the check could not conclude (see `note`). */
  heard: boolean | null;
  /** Per tone, in dB: rise over the floor, the floor itself and the level during the burst (dBFS). */
  riseDb: number[];
  floorDb: number[];
  levelDb: number[];
  note: string | null;
}

export interface PilotStatus {
  context: string;
  sampleRate: number | null;
  capture: CaptureState;
  captureLabel: string | null;
  sinkId: string | null;
  appMuted: boolean;
  verdict: AudioVerdictValue | null;
  pending: AudioVerdictValue | null;
  bursts: number;
  lastBurst: PilotBurstReport | null;
  /** Why there is no verdict right now (null while testing normally). */
  blockedBy: string | null;
}

export interface PilotAudioOptions {
  /** The device the published microphone uses right now (undefined: unknown → default device). */
  getMicDeviceId: () => string | undefined;
  /** The output device the call plays through (undefined: the default). */
  getSinkId: () => string | undefined;
  /** The verdict changed (null: no verdict). */
  onVerdict: (verdict: AudioVerdict | null) => void;
}

export interface PilotAudio {
  /** The manager muted the station's speaker from the app (or un-muted it). */
  setAppMuted: (muted: boolean) => void;
  status: () => PilotStatus;
  dispose: () => void;
}

interface Block {
  /** Audio-clock time at the END of the block. */
  t: number;
  /** Power of each watched tone (amplitude², 1 = full scale). */
  p: number[];
  rms: number;
}

interface Burst {
  /** Audio-clock time the burst starts at. */
  t0: number;
  /** The same moment on the wall clock. */
  at: number;
  tones: number;
}

interface Capture {
  stream: MediaStream;
  track: MediaStreamTrack;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
  sink: GainNode;
  /** What was asked for (may differ from what the browser opened). */
  requestedDeviceId: string | undefined;
  frequencies: number[];
}

type SinkAwareContext = AudioContext & { setSinkId?: (id: string) => Promise<void>; sinkId?: unknown };

/* ── Small helpers ─────────────────────────────────────────────────────── */

/** Waits for a promise and swallows its failure — nothing here may reject unhandled. */
export async function quietly(promise: Promise<unknown> | undefined) {
  try {
    await promise;
  } catch {
    /* never break the call */
  }
}

function toDb(power: number): number {
  return DB_PER_POWER_DECADE * Math.log10(Math.max(power, POWER_FLOOR));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * HALF)] ?? 0;
}

function isBlock(data: unknown): data is Block {
  if (!data || typeof data !== "object") return false;
  const x = data as Record<string, unknown>;
  return typeof x.t === "number" && typeof x.rms === "number" && Array.isArray(x.p);
}

function createContext(): AudioContext {
  try {
    return new AudioContext({ sampleRate: CONTEXT_SAMPLE_RATE, latencyHint: "interactive" });
  } catch {
    return new AudioContext(); // the device refuses 48 kHz: take its own rate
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

/**
 * Compares the tones during the burst with the same tones just before it.
 * The burst level is the best run of `HOLD_BLOCKS` blocks in a row, taking the
 * WEAKEST block of each run: a sustained tone keeps every block high, a short
 * noise (a pan, a door) does not. Pure (exported so it can be checked offline).
 */
export function judgeBurst(blocks: Block[], burst: Burst, blockSeconds: number, minRiseDb: number): PilotBurstReport {
  const tones = Array.from({ length: burst.tones }, (_, i) => i);
  const inconclusive = (note: string): PilotBurstReport => ({
    at: burst.at,
    heard: null,
    riseDb: [],
    floorDb: [],
    levelDb: [],
    note,
  });

  const pre = blocks.filter((b) => b.t <= burst.t0 && b.t - blockSeconds >= burst.t0 - PRE_WINDOW_SECONDS);
  const searchEnd = burst.t0 + BURST_SECONDS + SEARCH_TAIL_SECONDS;
  const search = blocks.filter((b) => b.t - blockSeconds >= burst.t0 && b.t <= searchEnd);
  const expected = Math.floor((BURST_SECONDS + SEARCH_TAIL_SECONDS) / blockSeconds);
  if (pre.length < MIN_PRE_BLOCKS || search.length < Math.max(HOLD_BLOCKS, expected * MIN_SEARCH_SHARE)) {
    return inconclusive("audio_dropped");
  }
  if (median(pre.map((b) => b.rms)) < DEAD_CAPTURE_RMS && median(search.map((b) => b.rms)) < DEAD_CAPTURE_RMS) {
    return inconclusive("dead_microphone");
  }

  const floors = tones.map((f) => Math.max(median(pre.map((b) => b.p[f] ?? 0)), POWER_FLOOR));
  const runs = Array.from({ length: search.length - HOLD_BLOCKS + 1 }, (_, i) => search.slice(i, i + HOLD_BLOCKS));
  const best = runs
    .map((run) => {
      const held = tones.map((f) => Math.min(...run.map((b) => b.p[f] ?? 0)));
      const weakest = Math.min(...held.map((power, f) => power / floors[f]));
      return { held, weakest };
    })
    .reduce((a, b) => (b.weakest > a.weakest ? b : a));

  const riseDb = best.held.map((power, f) => toDb(power) - toDb(floors[f]));
  return {
    at: burst.at,
    heard: riseDb.every((rise) => rise >= minRiseDb),
    riseDb,
    floorDb: floors.map(toDb),
    levelDb: best.held.map(toDb),
    note: null,
  };
}

/* ── The engine ────────────────────────────────────────────────────────── */

export function createPilotAudio(options: PilotAudioOptions): PilotAudio {
  let disposed = false;
  let busy = false;
  let ctx: AudioContext | null = null;
  let moduleLoadedFor: AudioContext | null = null;
  let capture: Capture | null = null;
  let captureState: CaptureState = "idle";
  let appliedSinkId: string | null = null;
  let blocks: Block[] = [];
  let lastBlockAt = 0;
  let burst: Burst | null = null;
  let nextBurstAt = 0;
  let bursts = 0;
  let lastBurst: PilotBurstReport | null = null;
  let inconclusiveRun = 0;
  let appMuted = false;
  let verdict: AudioVerdict | null = null;
  let pending: AudioVerdict | null = null;
  let blockedBy: string | null = "starting";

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

  /** The check cannot even run (context suspended, no capture): it starts over as soon as it can. */
  const suspend = (reason: string) => {
    burst = null;
    // Soon after it can run again, but never faster than the re-check pace.
    nextBurstAt = Math.min(nextBurstAt, Date.now() + BURST_RECHECK_MS);
    withdraw(reason);
  };

  const closeCapture = (state: CaptureState) => {
    const old = capture;
    capture = null;
    captureState = state;
    blocks = [];
    burst = null;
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
  const applyReading = (report: PilotBurstReport) => {
    if (report.heard === null) {
      inconclusiveRun += 1;
      // One odd result is re-checked soon; a microphone that stays unusable is
      // only probed at the normal pace (no chirp every few seconds).
      const givenUp = inconclusiveRun >= MAX_INCONCLUSIVE;
      nextBurstAt = Date.now() + (givenUp ? BURST_INTERVAL_MS : BURST_RECHECK_MS);
      if (givenUp) withdraw(report.note ?? "inconclusive");
      return;
    }
    inconclusiveRun = 0;
    blockedBy = null;
    const reading: AudioVerdictValue = report.heard ? "heard" : "silent";
    if (verdict?.value === reading) {
      pending = null;
      nextBurstAt = Date.now() + BURST_INTERVAL_MS;
      return;
    }
    if (pending?.value === reading) {
      const confirmed = pending;
      pending = null;
      nextBurstAt = Date.now() + BURST_INTERVAL_MS;
      emit(confirmed);
      return;
    }
    pending = { value: reading, since: report.at };
    nextBurstAt = Date.now() + BURST_RECHECK_MS;
  };

  const playBurst = (context: AudioContext, current: Capture) => {
    const t0 = context.currentTime + BURST_LEAD_SECONDS;
    const end = t0 + BURST_SECONDS;
    const gain = context.createGain();
    const level = Math.min(1, Math.max(0, pilotTuning.gain));
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(level, t0 + BURST_FADE_SECONDS);
    gain.gain.setValueAtTime(level, end - BURST_FADE_SECONDS);
    gain.gain.linearRampToValueAtTime(0, end);
    gain.connect(context.destination);
    const oscillators = current.frequencies.map((frequency) => {
      const osc = context.createOscillator();
      osc.type = "sine";
      osc.frequency.value = frequency;
      osc.connect(gain);
      osc.start(t0);
      osc.stop(end + BURST_STOP_MARGIN_SECONDS);
      return osc;
    });
    oscillators[0]?.addEventListener("ended", () => {
      try {
        oscillators.forEach((osc) => osc.disconnect());
        gain.disconnect();
      } catch {
        /* ignore */
      }
    });
    bursts += 1;
    burst = { t0, at: Date.now() + BURST_LEAD_SECONDS * MS_PER_SECOND, tones: current.frequencies.length };
  };

  /** Runs for every measured block (~23 per second): judges a finished burst, or starts the next one. */
  const onBlock = (block: Block) => {
    if (disposed || !ctx || !capture) return;
    blocks = [...blocks.slice(-(RING_BLOCKS - 1)), block];
    lastBlockAt = Date.now();
    const blockSeconds = METER_BLOCK_SIZE / ctx.sampleRate;

    if (burst) {
      if (block.t < burst.t0 + BURST_SECONDS + SEARCH_TAIL_SECONDS) return;
      const finished = burst;
      burst = null;
      const report = capture.track.muted
        ? { at: finished.at, heard: null, riseDb: [], floorDb: [], levelDb: [], note: "microphone_muted" }
        : judgeBurst(blocks, finished, blockSeconds, pilotTuning.minRiseDb);
      lastBurst = report;
      if (!appMuted) applyReading(report);
      return;
    }

    if (appMuted || Date.now() < nextBurstAt) return;
    if (ctx.state !== "running" || blocks.length < MIN_PRE_BLOCKS * HOLD_BLOCKS) return;
    playBurst(ctx, capture);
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
    const rate = track.getSettings().sampleRate;
    if (rate !== undefined && rate < MIN_CAPTURE_SAMPLE_RATE) return refuse("low_sample_rate");
    if (!(await loadWorklet(context))) return refuse("worklet_failed");
    // Unmounted, or the context was replaced, while the microphone was opening.
    if (disposed || ctx !== context) return refuse("idle");
    const frequencies = [...pilotTuning.frequencies];
    const node = new AudioWorkletNode(context, WORKLET_PROCESSOR, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: "explicit",
      processorOptions: { frequencies, blockSize: METER_BLOCK_SIZE },
    });
    // The meter writes nothing to its output; the silent path to the destination
    // only makes sure the browser keeps pulling audio through it.
    const sink = context.createGain();
    sink.gain.value = 0;
    const source = context.createMediaStreamSource(stream);
    source.connect(node);
    node.connect(sink);
    sink.connect(context.destination);
    node.port.onmessage = (event: MessageEvent<unknown>) => {
      try {
        if (isBlock(event.data)) onBlock(event.data);
      } catch {
        /* never break the call */
      }
    };
    track.addEventListener("ended", () => {
      if (capture?.track === track) closeCapture("ended");
    });
    capture = { stream, track, source, node, sink, requestedDeviceId: deviceId, frequencies };
    captureState = "ok";
    lastBlockAt = Date.now();
  };

  /** The pilot must leave through the same output device as the call. */
  const followSink = async (context: SinkAwareContext) => {
    const wanted = options.getSinkId();
    if (!wanted || wanted === appliedSinkId || typeof context.setSinkId !== "function") return;
    try {
      await context.setSinkId(wanted);
      appliedSinkId = wanted;
    } catch {
      /* tried again on the next housekeeping round */
    }
  };

  /** Every few seconds: keep the context running and the capture open on the right device. */
  const housekeeping = async () => {
    if (disposed || busy) return;
    busy = true;
    try {
      if (!ctx || ctx.state === "closed") {
        closeCapture("idle");
        ctx = createContext();
        appliedSinkId = null;
      }
      const context = ctx;
      // Never awaited: without an autoplay permission resume() stays pending forever.
      if (context.state !== "running") void quietly(context.resume());
      await followSink(context);

      const wantedDevice = options.getMicDeviceId();
      const deviceChanged = !!capture && wantedDevice !== undefined && wantedDevice !== capture.requestedDeviceId;
      const tonesChanged = !!capture && capture.frequencies.join() !== pilotTuning.frequencies.join();
      const stalled = !!capture && context.state === "running" && Date.now() - lastBlockAt > STALL_MS;
      if (deviceChanged || tonesChanged || stalled) closeCapture("idle");
      if (!capture) await openCapture(context, wantedDevice);

      if (disposed) return;
      if (context.state !== "running") suspend(`context_${context.state}`);
      else if (!capture) suspend(`capture_${captureState}`);
      else if (blockedBy?.startsWith("context_") || blockedBy?.startsWith("capture_")) blockedBy = "starting";
    } catch {
      suspend("error");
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
      burst = null;
      inconclusiveRun = 0;
      nextBurstAt = 0;
      // Muted from the app: silent, from this moment. Un-muted: the acoustic check decides again.
      emit(muted ? { value: "silent", since: Date.now() } : null);
    },

    status() {
      const context = ctx as SinkAwareContext | null;
      return {
        context: context?.state ?? "none",
        sampleRate: context?.sampleRate ?? null,
        capture: captureState,
        captureLabel: capture?.track.label ?? null,
        sinkId: typeof context?.sinkId === "string" ? context.sinkId : appliedSinkId,
        appMuted,
        verdict: verdict?.value ?? null,
        pending: pending?.value ?? null,
        bursts,
        lastBurst,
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
