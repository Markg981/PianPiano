import { describe, expect, it } from 'vitest';
import { isAudioAnalysis, audioToScore, defaultOptions } from '../src/transcribe/arrange';
import { activations, analyseSamples, type PitchModel } from '../src/transcribe/browser/analyse';
import { beatFrames, estimateTempo, meter, near, noteEnvelope, settle, trackBeats } from '../src/transcribe/browser/beats';
import { findChords } from '../src/transcribe/browser/chords';
import { FPS, HOP, KEYS, outputToNotes, pianoNotes, SAMPLE_RATE, topLine, WINDOW } from '../src/transcribe/browser/notes';
import { onsetCurves } from '../src/transcribe/browser/spectrum';

/** Attivazioni come quelle del modello: `notes` = [inizio, fine, tasto, forza] in secondi. */
function paint(seconds: number, notes: Array<[number, number, number, number]>) {
  const n = Math.floor(seconds * FPS);
  const frames = new Float32Array(n * KEYS).fill(0.02);
  const onsets = new Float32Array(n * KEYS).fill(0.02);
  for (const [s, e, m, a] of notes) {
    const from = Math.round(s * FPS);
    for (let t = from; t < Math.min(n, Math.round(e * FPS)); t++) frames[t * KEYS + m - 21] = a;
    for (const [d, w] of [[-1, 0.5], [0, 1], [1, 0.5]]) if (from + d >= 0 && from + d < n) onsets[(from + d) * KEYS + m - 21] = a * w;
  }
  return { frames, onsets };
}
const round = (notes: Array<[number, number, number, number]>) => notes.map(([s, , p]) => [Math.round(s * 10) / 10, p]);

describe('dalle attivazioni alle note', () => {
  it('ritrova attacchi, altezze e note ribattute', () => {
    const { frames, onsets } = paint(4, [[0.5, 1, 60, 0.9], [1.1, 1.6, 60, 0.9], [1.1, 2, 64, 0.8], [2.5, 3.5, 67, 0.7]]);
    expect(round(outputToNotes(frames, onsets))).toEqual([[0.5, 60], [1.1, 60], [1.1, 64], [2.5, 67]]);
  });
  it('scarta ciò che è troppo breve o fuori estensione', () => {
    const { frames, onsets } = paint(3, [[0.5, 0.56, 60, 0.9], [1, 2, 40, 0.9], [1, 2, 72, 0.9]]);
    expect(round(outputToNotes(frames, onsets, { low: 58, high: 96 }))).toEqual([[1, 72]]);
  });
  it('pianoforte: via le armoniche deboli, ma non un’ottava suonata davvero', () => {
    const ghost = paint(3, [[0.5, 2, 48, 0.95], [0.5, 1.5, 60, 0.66 * 0.95], [0.5, 1.5, 55, 0.9]]);
    expect(round(pianoNotes(ghost.frames, ghost.onsets))).toEqual([[0.5, 48], [0.5, 55]]);
    const octave = paint(3, [[0.5, 2, 48, 0.9], [0.5, 2, 60, 0.85]]);
    expect(round(pianoNotes(octave.frames, octave.onsets))).toEqual([[0.5, 48], [0.5, 60]]);
  });
  it('nella canzone tiene una sola linea, quella in alto', () => {
    expect(topLine([[0, 2, 60, 0.9], [0.5, 1, 76, 0.7], [1, 1.5, 74, 0.7]]).map((n) => n[2])).toEqual([60, 76, 74, 60]);
  });
});

describe('battito e metro', () => {
  const clicks = (bpm: number, bar: number, count: number): Array<[number, number, number, number]> =>
    Array.from({ length: count }, (_, i) => [0.4 + (i * 60) / bpm, 0.5 + (i * 60) / bpm, i % bar === 0 ? 40 : 72, i % bar === 0 ? 110 : 60]);
  it('trova la velocità, anche con attacchi imprecisi', () => {
    // Oltre i 130 circa può scegliere la metà: nell'app c'è «Raddoppiato» apposta.
    for (const bpm of [72, 96, 120]) {
      const notes = clicks(bpm, 4, 48).map(([s, e, m, v], i): [number, number, number, number] => [s + ((i * 7) % 5 - 2) * 0.006, e, m, v]);
      const seconds = (48 * 60) / bpm + 1;
      const beats = trackBeats(noteEnvelope(notes, seconds), 100, seconds);
      const gap = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b)[beats.length >> 1];
      expect(Math.abs(60 / gap - bpm), `${bpm}`).toBeLessThan(3);
      expect(beats[0]).toBeLessThanOrEqual(0.05);
      expect(beats[beats.length - 1]).toBeGreaterThanOrEqual(seconds);
    }
  });
  it('distingue tre e quattro quarti e sa dove cade il battito forte', () => {
    for (const bar of [3, 4]) {
      const notes = clicks(100, bar, 48);
      const beats = notes.map((n) => n[0]);
      const r = settle(beats, (b) => near(b, notes, (n) => n[3]));
      expect(r).toMatchObject({ beatsPerBar: bar, first: 0 });
    }
    expect(meter([1, 2, 3])).toMatchObject({ beatsPerBar: 4, strength: 0 });
  });
  it('il silenzio non lo blocca', () => {
    expect(trackBeats(new Float64Array(500), 100, 5).length).toBeGreaterThan(5);
    expect(beatFrames(new Float64Array(200), 100, 100).every(Number.isFinite)).toBe(true);
    expect(estimateTempo(new Float64Array(500), 100)).toBeGreaterThan(0);
  });
  it('gli attacchi si vedono anche nel suono', () => {
    const y = new Float32Array(SAMPLE_RATE * 2);
    for (const at of [0.5, 1, 1.5]) for (let i = 0; i < 2000; i++) y[Math.round(at * SAMPLE_RATE) + i] = Math.sin((2 * Math.PI * 90 * i) / SAMPLE_RATE) * Math.exp(-i / 600);
    const c = onsetCurves(y, SAMPLE_RATE);
    const peaks = [0.5, 1, 1.5].map((t) => Math.max(...c.low.slice(Math.floor((t - 0.06) * c.fps), Math.ceil((t + 0.06) * c.fps))));
    expect(Math.min(...peaks)).toBeGreaterThan(4 * c.low[Math.round(0.8 * c.fps)]);
  });
});

describe('accordi', () => {
  it('riconosce maggiore e minore e unisce i battiti uguali', () => {
    const chord = (at: number, root: number, minor: boolean): Array<[number, number, number, number]> => [
      [at, at + 2, 36 + root, 0.9], [at, at + 2, 60 + root, 0.7], [at, at + 2, 60 + root + (minor ? 3 : 4), 0.7], [at, at + 2, 67 + root, 0.7],
    ];
    const { frames } = paint(8, [...chord(0, 0, false), ...chord(2, 7, false), ...chord(4, 9, true), ...chord(6, 5, false)]);
    const beats = Array.from({ length: 17 }, (_, i) => i * 0.5);
    expect(findChords(frames, beats).map((c) => [c.start, c.root, c.minor])).toEqual([[0, 0, false], [2, 7, false], [4, 9, true], [6, 5, false]]);
  });
});

describe('dall’audio allo spartito, con un modello finto', () => {
  const seconds = 16;
  const tune = [60, 62, 64, 65, 67, 65, 64, 62];
  const notes: Array<[number, number, number, number]> = Array.from({ length: 28 }, (_, i) => [0.5 + i * 0.5, 0.95 + i * 0.5, tune[i % 8], 0.9]);
  for (let b = 0; b < 7; b++) notes.push([0.5 + b * 2, 2.3 + b * 2, 43, 0.95]);
  const all = paint(seconds, notes);
  /** Il modello vede solo la finestra: qui si leggono le attivazioni nel punto giusto. */
  const fake = (): { model: PitchModel; seen: number[] } => {
    let w = 0;
    const seen: number[] = [];
    const cut = (src: Float32Array, from: number) => {
      const out = new Float32Array(172 * KEYS);
      for (let t = 0; t < 172; t++) if (from + t >= 0 && (from + t + 1) * KEYS <= src.length) out.set(src.subarray((from + t) * KEYS, (from + t + 1) * KEYS), t * KEYS);
      return out;
    };
    return {
      seen,
      model: async (input) => {
        seen.push(input.length);
        const from = w++ * 142 - 15;
        return { frames: cut(all.frames, from), onsets: cut(all.onsets, from) };
      },
    };
  };
  it('le finestre si ricuciono senza buchi né doppioni', async () => {
    const { model, seen } = fake();
    const out = await activations(new Float32Array(seconds * SAMPLE_RATE), model, () => undefined);
    expect(out.frames).toEqual(all.frames);
    expect(new Set(seen)).toEqual(new Set([WINDOW]));
    expect(WINDOW).toBe(2 * SAMPLE_RATE - HOP);
  });
  it('produce un’analisi valida, da cui nasce uno spartito', async () => {
    const steps: string[] = [];
    const a = await analyseSamples(new Float32Array(seconds * SAMPLE_RATE), 'piano', fake().model, (s) => steps.push(s));
    if (typeof a === 'string') throw new Error(a);
    expect(isAudioAnalysis(a)).toBe(true);
    expect(a.notes.length).toBe(notes.length);
    expect(new Set(steps)).toEqual(new Set(['notes', 'beat']));
    const score = audioToScore(a, 'Prova', { ...defaultOptions(a), version: 'full' });
    expect(Math.abs(score.tempoBpm - 120)).toBeLessThanOrEqual(3);
  });
  it('il silenzio diventa un messaggio, non uno spartito vuoto', async () => {
    const silent: PitchModel = async () => ({ frames: new Float32Array(172 * KEYS), onsets: new Float32Array(172 * KEYS) });
    expect(await analyseSamples(new Float32Array(4 * SAMPLE_RATE), 'piano', silent, () => undefined)).toBe('no-piano');
    expect(await analyseSamples(new Float32Array(4 * SAMPLE_RATE), 'song', silent, () => undefined)).toBe('nothing');
  });
});
