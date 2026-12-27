/**
 * Battito e metro, con lo stesso procedimento del servizio per computer (`audio/pipeline.py`):
 * velocità dall'autocorrelazione, battiti con la programmazione dinamica di Ellis (la stessa di
 * librosa), metro dal peso dei battiti. Funzioni pure, senza audio né browser.
 */

type Timed = readonly [number, number, number, number];

export function median(list: readonly number[]): number {
  if (list.length === 0) return 0;
  const s = [...list].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
const mean = (list: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < list.length; i++) s += list[i];
  return list.length ? s / list.length : 0;
};
function percentile(list: readonly number[], p: number): number {
  const s = [...list].sort((a, b) => a - b);
  const at = (s.length - 1) * p;
  const lo = Math.floor(at);
  return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (at - lo);
}

/** Sotto questa altezza una nota conta come basso: dipende dal registro del brano. */
export function bassLimit(notes: readonly Timed[]): number {
  return Math.min(60, Math.max(48, percentile(notes.map((n) => n[2]), 0.3)));
}

/** Quanto «attacca» la musica a ogni istante, ricavato dalle note. */
export function noteEnvelope(notes: readonly Timed[], seconds: number, fps = 100): Float64Array {
  const env = new Float64Array(Math.floor(seconds * fps) + fps);
  const low = bassLimit(notes);
  for (const [start, , pitch, velocity] of notes) {
    const i = Math.round(start * fps);
    if (i >= 0 && i < env.length) env[i] += (velocity / 127) ** 1.5 * (pitch < low ? 1.4 : 1);
  }
  const out = new Float64Array(env.length);
  for (let i = 0; i < env.length; i++) {
    if (env[i] === 0) continue;
    const v = Math.sqrt(env[i]);
    for (let d = -4; d <= 4; d++) if (i + d >= 0 && i + d < out.length) out[i + d] += v * Math.exp(-0.5 * (d / 1.5) ** 2);
  }
  return out;
}

/** Velocità in battiti al minuto: autocorrelazione su finestre di otto secondi, con preferenza per i tempi medi. */
export function estimateTempo(env: ArrayLike<number>, fps: number, around = 100, spread = 0.8): number {
  const size = Math.min(env.length, Math.round(8 * fps));
  const minLag = Math.max(1, Math.ceil((60 * fps) / 320));
  const maxLag = Math.min(size - 1, Math.floor((60 * fps) / 25));
  if (maxLag <= minLag) return around;
  const hann = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const total = new Float64Array(maxLag + 1);
  const x = new Float64Array(size);
  const hop = Math.max(1, Math.round(fps / 3));
  for (let c = 0; c < env.length; c += hop) {
    let power = 0;
    for (let i = 0; i < size; i++) {
      const at = c - (size >> 1) + i;
      x[i] = at >= 0 && at < env.length ? env[at] * hann[i] : 0;
      power += x[i] * x[i];
    }
    if (power <= 0) continue;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let s = 0;
      for (let i = lag; i < size; i++) s += x[i] * x[i - lag];
      total[lag] += s / power;
    }
  }
  let best = around;
  let score = -Infinity;
  const windows = Math.ceil(env.length / hop);
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * fps) / lag;
    const v = Math.log1p((1e6 * total[lag]) / windows) - 0.5 * (Math.log2(bpm / around) / spread) ** 2;
    if (v > score) {
      score = v;
      best = bpm;
    }
  }
  return best;
}

/** Fotogrammi in cui cade il battito, data la velocità. */
export function beatFrames(env: ArrayLike<number>, fps: number, bpm: number, tightness = 120): number[] {
  const n = env.length;
  const m = mean(env);
  let variance = 0;
  for (let i = 0; i < n; i++) variance += (env[i] - m) ** 2;
  const std = Math.sqrt(variance / Math.max(1, n - 1)) || 1;
  const period = Math.round((60 * fps) / bpm);
  const kernel = Float64Array.from({ length: 2 * period + 1 }, (_, i) => Math.exp(-0.5 * (((i - period) * 32) / period) ** 2));
  const local = new Float64Array(n);
  const reach = Math.min(period, Math.ceil(period / 5));
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let d = -reach; d <= reach; d++) if (i + d >= 0 && i + d < n) s += (env[i + d] / std) * kernel[d + period];
    local[i] = s;
  }
  const from = -2 * period;
  const to = -Math.round(period / 2);
  const cost = Float64Array.from({ length: to - from + 1 }, (_, i) => -tightness * Math.log(-(from + i) / period) ** 2);
  const score = new Float64Array(n);
  const back = new Int32Array(n);
  const peak = 0.01 * local.reduce((a, b) => Math.max(a, b), 0);
  let first = true;
  for (let i = 0; i < n; i++) {
    let best = -Infinity;
    let at = -1;
    for (let j = 0; j < cost.length; j++) {
      const t = i + from + j;
      const v = cost[j] + (t >= 0 ? score[t] : 0);
      if (v > best) {
        best = v;
        at = t;
      }
    }
    score[i] = local[i] + best;
    // Prima del primo suono vero non c'è nessun battito a cui agganciarsi.
    if (first && local[i] < peak) back[i] = -1;
    else {
      back[i] = at;
      first = false;
    }
  }
  const tops: number[] = [];
  for (let i = 1; i < n; i++) if (score[i] > score[i - 1] && score[i] >= (i + 1 < n ? score[i + 1] : -Infinity)) tops.push(i);
  if (tops.length === 0) return [];
  const half = median(tops.map((i) => score[i])) / 2;
  let i = [...tops].reverse().find((t) => score[t] > half) ?? tops[tops.length - 1];
  const beats: number[] = [];
  while (i >= 0) {
    beats.push(i);
    i = back[i];
  }
  return beats.reverse();
}

/** Battiti in secondi, estesi a tutto il brano. */
export function trackBeats(env: ArrayLike<number>, fps: number, seconds: number): number[] {
  let max = 0;
  for (let i = 0; i < env.length; i++) max = Math.max(max, env[i]);
  const even = (step: number) => Array.from({ length: Math.floor(seconds / step) + 2 }, (_, i) => i * step);
  if (max <= 0) return even(0.5);
  let bpm = estimateTempo(env, fps);
  while (bpm > 160) bpm /= 2;
  while (bpm < 55) bpm *= 2;
  let beats = beatFrames(env, fps, bpm).map((f) => f / fps);
  if (beats.length < 4) beats = even(60 / bpm);
  const gaps = beats.slice(1).map((b, i) => b - beats[i]);
  const first = median(gaps.slice(0, 8));
  const last = median(gaps.slice(-8));
  while (beats[0] > 0.05) beats.unshift(beats[0] - first);
  while (beats[beats.length - 1] < seconds) beats.push(beats[beats.length - 1] + last);
  return beats;
}

/** Battiti per battuta, primo battito forte e quanto la risposta è netta. */
export function meter(weights: readonly number[]): { beatsPerBar: 3 | 4; first: number; strength: number } {
  const m = mean(weights);
  const std = Math.sqrt(mean(weights.map((w) => (w - m) ** 2)));
  if (weights.length < 12 || std < 1e-9) return { beatsPerBar: 4, first: 0, strength: 0 };
  const w = weights.map((x) => (x - m) / std);
  const contrast = (bar: number) => {
    const means = Array.from({ length: bar }, (_, p) => mean(w.filter((_x, i) => i % bar === p)));
    const p = means.indexOf(Math.max(...means));
    return { strength: means[p] - mean(means.filter((_x, i) => i !== p)), first: p };
  };
  const four = contrast(4);
  const three = contrast(3);
  return three.strength > four.strength * 1.25 && three.strength > 0.35 ? { beatsPerBar: 3, ...three } : { beatsPerBar: 4, ...four };
}

/** Battito e metro definitivi: se a velocità doppia emerge un 3/4 netto, il battito trovato era la metà. */
export function settle(beats: number[], weigh: (beats: readonly number[]) => number[]): { beats: number[]; beatsPerBar: 3 | 4; first: number } {
  const one = meter(weigh(beats));
  const gaps = beats.slice(1).map((b, i) => b - beats[i]);
  if (60 / median(gaps) <= 95) {
    const double = beats.flatMap((b, i) => (i + 1 < beats.length ? [b, (b + beats[i + 1]) / 2] : [b]));
    const two = meter(weigh(double));
    if (two.beatsPerBar === 3 && two.strength > 0.9 && two.strength > one.strength) return { beats: double, beatsPerBar: 3, first: two.first };
  }
  return { beats, beatsPerBar: one.beatsPerBar, first: one.first };
}

/** Somma di `value(nota)` per le note che attaccano vicino a ogni battito. */
export function near(beats: readonly number[], notes: readonly Timed[], value: (n: Timed) => number): number[] {
  const out = new Array<number>(beats.length).fill(0);
  for (const n of notes) {
    let lo = 0;
    let hi = beats.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid] < n[0]) lo = mid + 1;
      else hi = mid;
    }
    const i = lo > 0 && Math.abs(beats[lo - 1] - n[0]) <= Math.abs(beats[lo] - n[0]) ? lo - 1 : lo;
    if (Math.abs(beats[i] - n[0]) < 0.07) out[i] += value(n);
  }
  return out;
}

/** Peso di una nota come appoggio del battito forte. */
export function noteForce(notes: readonly Timed[]): (n: Timed) => number {
  const low = bassLimit(notes);
  return (n) => (n[3] / 127) * (n[2] < low ? 2.5 : 0.5) * Math.min(1.5, n[1] - n[0] + 0.3);
}
