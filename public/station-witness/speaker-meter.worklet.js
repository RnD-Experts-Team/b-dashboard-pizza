// Station witness: measures, side by side, the sound the station is PLAYING
// (the managers' voices, input 0) and the sound its microphone HEARS (input 1).
// Loaded by components/screen-project/station/speaker-check.ts. Hand-written
// plain JS (not bundled), served as a static file because the CSP only allows
// worklet modules from 'self'.
//
// Both inputs are cut into the same short frames (20 ms) on the same audio
// clock. For every frame and every voice band a band-pass filter gives the
// mean power of that input in that band. The page then checks whether the
// loudness pattern of what was played shows up in what the microphone heard.
// Nothing is ever played by this node: its output stays silent.

const FRAME_SECONDS = 0.02;
const FRAMES_PER_MESSAGE = 25;
const DEFAULT_BANDS_HZ = [700, 1500, 3000];
const BAND_Q = 1.2;
const INPUTS = 2;

/** Band-pass biquad (constant 0 dB peak gain), RBJ audio EQ cookbook. */
function bandPass(frequency, q) {
  const w0 = (2 * Math.PI * frequency) / sampleRate;
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return { b0: alpha / a0, b2: -alpha / a0, a1: (-2 * Math.cos(w0)) / a0, a2: (1 - alpha) / a0 };
}

class StationSpeakerMeter extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    const bands = Array.isArray(opts.bands) && opts.bands.length > 0 ? opts.bands : DEFAULT_BANDS_HZ;
    this.filters = bands.map((f) => bandPass(f, BAND_Q));
    this.bands = this.filters.length;
    this.frameSize = Math.max(128, Math.round(sampleRate * FRAME_SECONDS));
    // Filter memory and running sums: one slot per input and band.
    const slots = INPUTS * this.bands;
    this.x1 = new Float64Array(slots);
    this.x2 = new Float64Array(slots);
    this.y1 = new Float64Array(slots);
    this.y2 = new Float64Array(slots);
    this.sums = new Float64Array(slots);
    this.raw = 0; // microphone, unfiltered: tells a dead microphone from a quiet room
    this.count = 0;
    this.out = this.emptyBatch();
    this.stopped = false;
    this.port.onmessage = (event) => {
      if (event.data === "stop") this.stopped = true;
    };
  }

  emptyBatch() {
    return {
      frames: 0,
      played: new Float32Array(FRAMES_PER_MESSAGE * this.bands),
      heard: new Float32Array(FRAMES_PER_MESSAGE * this.bands),
      micRms: new Float32Array(FRAMES_PER_MESSAGE),
    };
  }

  process(inputs) {
    if (this.stopped) return false;
    const played = inputs[0] && inputs[0][0];
    const heard = inputs[1] && inputs[1][0];
    const length = (played && played.length) || (heard && heard.length) || 128;
    for (let i = 0; i < length; i++) {
      for (let input = 0; input < INPUTS; input++) {
        const channel = input === 0 ? played : heard;
        const x = channel ? channel[i] : 0;
        if (input === 1) this.raw += x * x;
        for (let band = 0; band < this.bands; band++) {
          const f = this.filters[band];
          const slot = input * this.bands + band;
          const y = f.b0 * x + f.b2 * this.x2[slot] - f.a1 * this.y1[slot] - f.a2 * this.y2[slot];
          this.x2[slot] = this.x1[slot];
          this.x1[slot] = x;
          this.y2[slot] = this.y1[slot];
          this.y1[slot] = y;
          this.sums[slot] += y * y;
        }
      }
      this.count += 1;
      if (this.count < this.frameSize) continue;

      const at = this.out.frames * this.bands;
      for (let band = 0; band < this.bands; band++) {
        this.out.played[at + band] = this.sums[band] / this.frameSize;
        this.out.heard[at + band] = this.sums[this.bands + band] / this.frameSize;
      }
      this.out.micRms[this.out.frames] = Math.sqrt(this.raw / this.frameSize);
      this.out.frames += 1;
      this.sums.fill(0);
      this.raw = 0;
      this.count = 0;

      if (this.out.frames === FRAMES_PER_MESSAGE) {
        this.port.postMessage({
          t: currentTime + (i + 1) / sampleRate,
          frameSeconds: this.frameSize / sampleRate,
          bands: this.bands,
          frames: this.out.frames,
          played: this.out.played,
          heard: this.out.heard,
          micRms: this.out.micRms,
        });
        this.out = this.emptyBatch();
      }
    }
    return true;
  }
}

registerProcessor("station-speaker-meter", StationSpeakerMeter);
