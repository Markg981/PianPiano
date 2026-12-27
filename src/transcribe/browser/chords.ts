import type { AudioAnalysis } from '../arrange';
import { FPS, frameToSeconds, KEYS } from './notes';

/**
 * Accordo maggiore o minore più probabile per ogni battito. Come nel servizio per computer (modelli
 * di accordo, tonalità, Viterbi), ma il «che note si sentono» viene dalle attivazioni di Basic Pitch.
 */
const LOWEST = 21;
const CHANGE = 1.6;

export function findChords(frames: Float32Array, beats: readonly number[]): AudioAnalysis['chords'] {
  const n = Math.floor(frames.length / KEYS);
  if (n === 0 || beats.length < 2) return [];
  // Fotogramma di ogni istante: la scala dei tempi del modello non è perfettamente lineare.
  const frameAt = (seconds: number) => {
    let f = Math.round(seconds * FPS);
    while (f > 0 && frameToSeconds(f) > seconds) f--;
    while (f < n - 1 && frameToSeconds(f) < seconds) f++;
    return Math.max(0, Math.min(n - 1, f));
  };
  const templates = Array.from({ length: 24 }, (_, k) => {
    const t = new Array<number>(12).fill(0);
    for (const [degree, w] of [[0, 1], [k >= 12 ? 3 : 4, 0.9], [7, 0.8]]) t[((k % 12) + degree) % 12] = w;
    return unit(t);
  });
  const emit: number[][] = [];
  const loud: number[] = [];
  for (let b = 0; b + 1 < beats.length; b++) {
    const from = frameAt(beats[b]);
    const to = Math.max(from + 1, frameAt(beats[b + 1]));
    const mid = new Array<number>(12).fill(0);
    const bass = new Array<number>(12).fill(0);
    let sum = 0;
    for (let t = from; t < to; t++) {
      for (let k = 0; k < KEYS; k++) {
        const v = frames[t * KEYS + k];
        if (v < 0.08) continue;
        const midi = k + LOWEST;
        sum += v;
        if (midi >= 48) mid[midi % 12] += v;
        if (midi < 55) bass[midi % 12] += v;
      }
    }
    loud.push(sum / (to - from));
    const v = unit(mid.map((x) => Math.log1p((4 * x) / (to - from))));
    const top = Math.max(...bass) + 1e-9;
    emit.push(templates.map((t, k) => 5 * t.reduce((s, x, i) => s + x * v[i], 0) + (bass[k % 12] + 0.35 * bass[(k + 7) % 12]) / top));
  }
  // Gli accordi estranei alla tonalità sono possibili ma più rari: quasi sempre è una terza letta male.
  const share = Array.from({ length: 24 }, (_, k) => emit.reduce((s, e) => s + Math.max(0, e[k]), 0));
  const keys = Array.from({ length: 12 }, (_, t) => [...[0, 5, 7].map((d) => (t + d) % 12), ...[2, 4, 9].map((d) => 12 + ((t + d) % 12))]);
  const inside = keys.reduce((a, b) => (total(b) > total(a) ? b : a));
  function total(key: number[]) {
    return key.reduce((s, k) => s + share[k], 0);
  }
  for (const e of emit) for (const k of inside) e[k] += 0.7;

  let cost = [...emit[0]];
  const back: number[][] = [];
  for (let t = 1; t < emit.length; t++) {
    const jump = cost.indexOf(Math.max(...cost));
    back.push(cost.map((c, k) => (c >= cost[jump] - CHANGE ? k : jump)));
    cost = cost.map((c, k) => Math.max(c, cost[jump] - CHANGE) + emit[t][k]);
  }
  const path = [cost.indexOf(Math.max(...cost))];
  for (let t = back.length - 1; t >= 0; t--) path.unshift(back[t][path[0]]);

  const quiet = 0.12 * [...loud].sort((a, b) => a - b)[Math.floor(0.9 * (loud.length - 1))];
  const out: AudioAnalysis['chords'] = [];
  path.forEach((k, i) => {
    if (loud[i] <= quiet) return;
    const last = out[out.length - 1];
    if (last && last.root === k % 12 && last.minor === k >= 12 && Math.abs(last.end - round(beats[i])) < 1e-6) last.end = round(beats[i + 1]);
    else out.push({ start: round(beats[i]), end: round(beats[i + 1]), root: k % 12, minor: k >= 12 });
  });
  return out;
}

const round = (x: number) => Math.round(x * 1000) / 1000;

function unit(v: number[]): number[] {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  const c = v.map((x) => x - m);
  const len = Math.hypot(...c) + 1e-9;
  return c.map((x) => x / len);
}
