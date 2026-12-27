/** Attacchi dal suono, non dalle note: nelle canzoni il battito lo dà soprattutto la batteria. */

export interface OnsetCurves {
  fps: number;
  /** Tutte le frequenze. */
  all: Float64Array;
  /** Solo i bassi, sotto i 200 Hz: cassa e basso segnano il battito forte. */
  low: Float64Array;
}

const SIZE = 2048;
const HOP = 256;

/** FFT in loco, base 2. `re` e `im` lunghi SIZE. */
function fft(re: Float64Array, im: Float64Array, cos: Float64Array, sin: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const c = cos[k * step];
        const s = sin[k * step];
        const a = i + k;
        const b = a + half;
        const xr = re[b] * c - im[b] * s;
        const xi = re[b] * s + im[b] * c;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);

export function onsetCurves(y: Float32Array, rate: number, onProgress: (f: number) => void = () => undefined): OnsetCurves {
  const frames = Math.floor(y.length / HOP) + 1;
  const window = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const cos = Float64Array.from({ length: SIZE / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / SIZE));
  const sin = Float64Array.from({ length: SIZE / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / SIZE));
  // 48 bande larghe come le sente l'orecchio.
  const bands = 48;
  const top = mel(rate / 2);
  const bandOf = Int32Array.from({ length: SIZE / 2 }, (_, i) => Math.min(bands - 1, Math.floor((mel((i * rate) / SIZE) / top) * bands)));
  const lowBins = Math.max(3, Math.ceil((200 * SIZE) / rate));
  const all = new Float64Array(frames);
  const low = new Float64Array(frames);
  const before = new Float64Array(bands).fill(-100);
  const beforeLow = new Float64Array(lowBins).fill(-100);
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  const power = new Float64Array(bands);
  const rise = new Float64Array(bands);
  for (let f = 0; f < frames; f++) {
    if (f % 512 === 0) onProgress(f / frames);
    for (let i = 0; i < SIZE; i++) {
      const at = f * HOP - SIZE / 2 + i;
      re[i] = at >= 0 && at < y.length ? y[at] * window[i] : 0;
    }
    im.fill(0);
    fft(re, im, cos, sin);
    power.fill(0);
    let lowRise = 0;
    for (let i = 1; i < SIZE / 2; i++) {
      const p = re[i] * re[i] + im[i] * im[i];
      power[bandOf[i]] += p;
      if (i < lowBins) {
        const db = 10 * Math.log10(Math.max(1e-4, p));
        lowRise += Math.max(0, db - beforeLow[i]);
        beforeLow[i] = db;
      }
    }
    for (let b = 0; b < bands; b++) {
      const db = 10 * Math.log10(Math.max(1e-4, power[b]));
      rise[b] = Math.max(0, db - before[b]);
      before[b] = db;
    }
    if (f === 0) continue;
    all[f] = [...rise].sort((a, b) => a - b)[bands >> 1];
    low[f] = lowRise / lowBins;
  }
  return { fps: rate / HOP, all, low };
}
