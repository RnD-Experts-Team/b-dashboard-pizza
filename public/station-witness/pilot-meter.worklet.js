// Station witness: measures how loud a few fixed frequencies are in the room.
// Loaded by components/screen-project/station/pilot-audio.ts. Hand-written plain
// JS (not bundled), served as a static file because the CSP only allows
// worklet modules from 'self'.
//
// The raw microphone is cut into blocks. For every block and every watched
// frequency a Goertzel filter (one bin of a Fourier transform, Hann window)
// gives the power of that tone, as amplitude squared (1 = full scale). One
// message per block goes to the page: { t, p, rms } where `t` is the audio
// clock at the END of the block, on the same AudioContext that plays the pilot
// tones, so the page can line both up exactly without relying on timers.

class StationPilotMeter extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    const frequencies = Array.isArray(opts.frequencies) ? opts.frequencies : [];
    this.size = Number.isInteger(opts.blockSize) && opts.blockSize >= 256 ? opts.blockSize : 2048;
    this.coeffs = frequencies.map((f) => 2 * Math.cos((2 * Math.PI * f) / sampleRate));
    this.s1 = new Float64Array(this.coeffs.length);
    this.s2 = new Float64Array(this.coeffs.length);
    this.window = new Float32Array(this.size);
    for (let i = 0; i < this.size; i++) {
      this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (this.size - 1));
    }
    // A Hann-windowed sine of amplitude A gives a Goertzel magnitude of A * N / 4.
    this.scale = 16 / (this.size * this.size);
    this.count = 0;
    this.sumSq = 0;
    this.stopped = false;
    this.port.onmessage = (event) => {
      if (event.data === "stop") this.stopped = true;
    };
  }

  process(inputs) {
    if (this.stopped) return false;
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true; // nothing connected (yet)
    const k = this.coeffs.length;
    for (let i = 0; i < channel.length; i++) {
      const x = channel[i];
      const w = x * this.window[this.count];
      for (let j = 0; j < k; j++) {
        const s0 = w + this.coeffs[j] * this.s1[j] - this.s2[j];
        this.s2[j] = this.s1[j];
        this.s1[j] = s0;
      }
      this.sumSq += x * x;
      this.count += 1;
      if (this.count === this.size) {
        const p = new Array(k);
        for (let j = 0; j < k; j++) {
          const a = this.s1[j];
          const b = this.s2[j];
          p[j] = Math.max(0, (a * a + b * b - this.coeffs[j] * a * b) * this.scale);
          this.s1[j] = 0;
          this.s2[j] = 0;
        }
        this.port.postMessage({
          t: currentTime + (i + 1) / sampleRate,
          p,
          rms: Math.sqrt(this.sumSq / this.size),
        });
        this.count = 0;
        this.sumSq = 0;
      }
    }
    return true;
  }
}

registerProcessor("station-pilot-meter", StationPilotMeter);
