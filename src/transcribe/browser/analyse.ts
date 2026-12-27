import type { AudioAnalysis } from '../arrange';
import { near, noteEnvelope, noteForce, settle, trackBeats } from './beats';
import { findChords } from './chords';
import { HOP, KEYS, outputToNotes, pianoNotes, SAMPLE_RATE, topLine, WINDOW } from './notes';
import { onsetCurves } from './spectrum';

/** Il modello, visto da qui: una finestra di campioni → attivazioni di note e di attacchi (172 × 88). */
export type PitchModel = (window: Float32Array) => Promise<{ frames: Float32Array; onsets: Float32Array }>;
/** Passi dell'analisi; chi mostra l'avanzamento li traduce. */
export type DeviceStep = 'notes' | 'beat' | 'chords' | 'melody';
export type DeviceFailure = 'no-piano' | 'nothing';

const OVERLAP_FRAMES = 30;
const OVERLAP = OVERLAP_FRAMES * HOP;
const HALF = OVERLAP_FRAMES / 2;

/** Passa tutto l'audio nel modello, a finestre sovrapposte, e ricuce le parti centrali. */
export async function activations(y: Float32Array, model: PitchModel, onProgress: (f: number) => void): Promise<{ frames: Float32Array; onsets: Float32Array }> {
  const hop = WINDOW - OVERLAP;
  const wanted = Math.floor(y.length * (86 / SAMPLE_RATE));
  const frames = new Float32Array(wanted * KEYS);
  const onsets = new Float32Array(wanted * KEYS);
  const windows = Math.ceil((y.length + OVERLAP / 2) / hop);
  let at = 0;
  for (let w = 0; w < windows && at < frames.length; w++) {
    onProgress(w / windows);
    const input = new Float32Array(WINDOW);
    // Davanti si aggiunge mezza sovrapposizione di silenzio: la prima parte utile parte da zero.
    const from = w * hop - OVERLAP / 2;
    input.set(y.subarray(Math.max(0, from), Math.min(y.length, from + WINDOW)), Math.max(0, -from));
    const out = await model(input);
    const total = out.frames.length / KEYS;
    const room = Math.min((total - 2 * HALF) * KEYS, frames.length - at);
    frames.set(out.frames.subarray(HALF * KEYS, HALF * KEYS + room), at);
    onsets.set(out.onsets.subarray(HALF * KEYS, HALF * KEYS + room), at);
    at += room;
  }
  return { frames, onsets };
}

/** Audio mono a 22 050 Hz → analisi, nella stessa forma che dà il servizio per computer. */
export async function analyseSamples(
  y: Float32Array,
  mode: 'piano' | 'song',
  model: PitchModel,
  report: (step: DeviceStep, progress: number) => void,
): Promise<AudioAnalysis | DeviceFailure> {
  const seconds = y.length / SAMPLE_RATE;
  const { frames, onsets } = await activations(y, model, (f) => report('notes', 0.05 + 0.8 * f));
  const round = (x: number) => Math.round(x * 1000) / 1000;
  const result = (notes: AudioAnalysis['notes'], rest: Pick<AudioAnalysis, 'melodyFrom' | 'chords' | 'beats' | 'beatsPerBar' | 'firstDownbeat'>): AudioAnalysis => ({
    version: 1,
    mode,
    seconds: Math.round(seconds * 100) / 100,
    notes: notes.map(([s, e, p, v]) => [round(s), round(e), p, v]),
    ...rest,
    beats: rest.beats.map(round),
  });

  if (mode === 'piano') {
    const found = pianoNotes(frames, onsets);
    const notes = found.map(([s, e, p, a]): AudioAnalysis['notes'][number] => [Math.max(0, s), Math.max(e, s + 0.03), p, Math.round(20 + 100 * Math.min(1, a))]);
    if (notes.length < 4) return 'no-piano';
    report('beat', 0.92);
    const force = noteForce(notes);
    const { beats, beatsPerBar, first } = settle(trackBeats(noteEnvelope(notes, seconds), 100, seconds), (b) => near(b, notes, force));
    return result(notes, { melodyFrom: 'piano', chords: [], beats, beatsPerBar, firstDownbeat: first });
  }

  report('beat', 0.86);
  const curves = onsetCurves(y, SAMPLE_RATE, (f) => report('beat', 0.86 + 0.06 * f));
  const peak = curves.low.reduce((a, b) => Math.max(a, b), 0) + 1e-9;
  const weigh = (b: readonly number[]) =>
    b.map((t) => {
      const i = Math.max(1, Math.min(curves.low.length - 2, Math.floor(t * curves.fps)));
      return Math.max(curves.low[i - 1], curves.low[i], curves.low[i + 1]) / peak;
    });
  const settled = settle(trackBeats(curves.all, curves.fps, seconds), weigh);
  const { beats, beatsPerBar } = settled;
  let first = settled.first;
  report('chords', 0.93);
  const chords = findChords(frames, beats);
  report('melody', 0.96);
  // Qui la voce non viene separata dagli strumenti: la melodia è la linea più acuta e forte.
  const notes = topLine(outputToNotes(frames, onsets, { low: 58, high: 96 }));
  if (notes.length < 4 && chords.length === 0) return 'nothing';
  if (chords.length >= 6) {
    // Gli accordi cambiano quasi sempre sul primo battito: decide la maggioranza.
    const index = new Map(beats.map((b, i) => [round(b), i]));
    const votes = new Array<number>(beatsPerBar).fill(0);
    for (const c of chords) {
      const i = index.get(c.start);
      if (i !== undefined) votes[i % beatsPerBar]++;
    }
    const top = Math.max(...votes);
    if (top >= 0.5 * votes.reduce((a, b) => a + b, 0)) first = votes.indexOf(top);
  }
  return result(notes, { melodyFrom: 'instrument', chords, beats, beatsPerBar, firstDownbeat: first });
}
