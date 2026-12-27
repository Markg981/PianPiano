import { midiToHz, typicalInharmonicity } from '../src/mic/detector';

/**
 * Suoni sintetici «da pianoforte» per provare l'ascolto dal microfono senza microfono: armoniche
 * con un po' di inarmonicità, attacco di pochi millisecondi con il colpo del martelletto,
 * decadimento più rapido per le armoniche alte.
 */

/** Numeri pseudo-casuali ripetibili: i test non devono dipendere dalla fortuna. */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface Played {
  midi: number;
  at: number;
  dur?: number;
  amp?: number;
  /** Scordatura in centesimi. */
  cents?: number;
}

export function pianoNote(out: Float32Array, sr: number, note: Played, rnd: () => number): void {
  const f0 = midiToHz(note.midi, note.cents ?? 0);
  const b = typicalInharmonicity(note.midi);
  const dur = note.dur ?? 0.5;
  const amp = note.amp ?? 0.2;
  const start = Math.round(note.at * sr);
  const length = Math.min(out.length - start, Math.round((dur + 0.4) * sr));
  const release = Math.round(dur * sr);
  for (let h = 1; h <= 16; h++) {
    const f = f0 * h * Math.sqrt(1 + b * h * h);
    if (f > 9000) break;
    const a = amp * Math.pow(h, -1.25);
    // Come in un pianoforte vero: gran parte del suono si spegne in fretta, il resto risuona a lungo.
    const slow = (0.7 + 2.5 * Math.pow(60 / Math.max(36, note.midi), 1.4)) / (1 + 0.12 * h);
    const fast = slow / 9;
    const phase = rnd() * Math.PI * 2;
    for (let i = 0; i < length; i++) {
      const t = i / sr;
      let env = Math.min(1, t / 0.004) * (0.65 * Math.exp(-t / fast) + 0.35 * Math.exp(-t / slow));
      if (i > release) env *= Math.exp(-(i - release) / (0.07 * sr));
      out[start + i] += a * env * Math.sin(2 * Math.PI * f * t + phase);
    }
  }
  // Il colpo del martelletto: un soffio di rumore brevissimo.
  for (let i = 0; i < Math.min(length, Math.round(0.02 * sr)); i++) out[start + i] += amp * 0.15 * (rnd() - 0.5) * Math.exp(-i / (0.005 * sr));
}

/** Un'esecuzione: note più un filo di rumore di fondo, come un microfono vero in una stanza tranquilla. */
export function perform(notes: Played[], seconds: number, sr = 44100, noise = 4e-4): Float32Array {
  const rnd = random(7 + notes.length * 31 + Math.round(seconds * 10));
  const out = new Float32Array(Math.round(seconds * sr));
  for (let i = 0; i < out.length; i++) out[i] = (rnd() - 0.5) * 2 * noise;
  for (const n of notes) pianoNote(out, sr, n, rnd);
  return out;
}
