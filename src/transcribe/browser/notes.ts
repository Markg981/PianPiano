/**
 * Dalle attivazioni di Basic Pitch alle note. È la traduzione dell'algoritmo originale di Spotify
 * (licenza Apache 2.0, vedi LICENSE-basic-pitch.txt), riscritto su vettori piatti: le matrici sono
 * `fotogrammi × 88 tasti`, una dopo l'altra. Le glissate non servono e non si calcolano.
 */

export const KEYS = 88;
export const SAMPLE_RATE = 22050;
export const HOP = 256;
/** Fotogrammi al secondo, arrotondati come nel modello. */
export const FPS = 86;
export const WINDOW = SAMPLE_RATE * 2 - HOP;
const FRAMES_PER_WINDOW = FPS * 2;
const WINDOW_OFFSET = (HOP / SAMPLE_RATE) * (FRAMES_PER_WINDOW - WINDOW / HOP) + 0.0018;
const LOWEST = 21;

/** [inizio, fine, tasto MIDI, forza 0–1] in secondi. */
export type FoundNote = [number, number, number, number];

export function frameToSeconds(frame: number): number {
  return (frame * HOP) / SAMPLE_RATE - WINDOW_OFFSET * Math.floor(frame / FRAMES_PER_WINDOW);
}

export interface NoteOptions {
  onset?: number;
  frame?: number;
  /** Durata minima in fotogrammi. */
  minLength?: number;
  low?: number;
  high?: number;
  /** Attacchi dedotti dai salti di energia. */
  infer?: boolean;
  /** Recupera anche le note senza un attacco riconosciuto. */
  tails?: boolean;
}

/** `frames` e `onsets` vengono modificati: fuori dall'estensione richiesta diventano zero. */
export function outputToNotes(frames: Float32Array, onsets: Float32Array, { onset = 0.5, frame = 0.3, minLength = 10, low = 21, high = 108, infer = true, tails = true }: NoteOptions = {}): FoundNote[] {
  const n = Math.floor(frames.length / KEYS);
  if (n < 3) return [];
  for (let k = 0; k < KEYS; k++) {
    if (k >= low - LOWEST && k <= high - LOWEST) continue;
    for (let t = 0; t < n; t++) frames[t * KEYS + k] = onsets[t * KEYS + k] = 0;
  }

  // Attacchi dedotti anche dai salti di energia: aiutano con le note ribattute.
  const starts = new Float32Array(n * KEYS);
  let onsetMax = 0;
  let diffMax = 0;
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < KEYS; k++) {
      const i = t * KEYS + k;
      onsetMax = Math.max(onsetMax, onsets[i]);
      if (t < 2) continue;
      const d = Math.max(0, Math.min(frames[i] - frames[i - KEYS], frames[i] - frames[i - 2 * KEYS]));
      starts[i] = d;
      diffMax = Math.max(diffMax, d);
    }
  }
  const scale = infer && diffMax > 0 ? onsetMax / diffMax : 0;
  for (let i = 0; i < starts.length; i++) starts[i] = Math.max(onsets[i], starts[i] * scale);

  const left = frames.slice();
  const notes: FoundNote[] = [];
  const tolerance = 11;
  const clear = (t: number, k: number) => {
    const i = t * KEYS + k;
    left[i] = 0;
    if (k < KEYS - 1) left[i + 1] = 0;
    if (k > 0) left[i - 1] = 0;
  };
  const add = (from: number, to: number, k: number) => {
    let sum = 0;
    for (let t = from; t < to; t++) sum += frames[t * KEYS + k];
    notes.push([frameToSeconds(from), frameToSeconds(to), k + LOWEST, sum / (to - from)]);
  };

  for (let t = n - 2; t >= 1; t--) {
    for (let k = KEYS - 1; k >= 0; k--) {
      const i = t * KEYS + k;
      const v = starts[i];
      if (v <= onset || v <= starts[i - KEYS] || v <= starts[i + KEYS]) continue;
      let end = t + 1;
      let quiet = 0;
      while (end < n - 1 && quiet < tolerance) {
        quiet = left[end * KEYS + k] < frame ? quiet + 1 : 0;
        end++;
      }
      end -= quiet;
      if (end - t <= minLength) continue;
      for (let j = t; j < end; j++) clear(j, k);
      add(t, end, k);
    }
  }

  // Ciò che resta e supera la soglia senza un attacco riconosciuto («melodia trick»).
  const order: number[] = [];
  if (tails) for (let i = 0; i < left.length; i++) if (left[i] > frame) order.push(i);
  order.sort((a, b) => left[b] - left[a]);
  for (const i of order) {
    if (left[i] <= frame) continue;
    const mid = Math.floor(i / KEYS);
    const k = i % KEYS;
    left[i] = 0;
    const walk = (dir: 1 | -1) => {
      let t = mid + dir;
      let quiet = 0;
      while (t > 0 && t < n - 1 && quiet < tolerance) {
        quiet = left[t * KEYS + k] < frame ? quiet + 1 : 0;
        clear(t, k);
        t += dir;
      }
      return t - dir * quiet;
    };
    const end = walk(1) - 1;
    const begin = walk(-1) + 1;
    if (end - begin <= minLength) continue;
    add(begin, end, k);
  }
  return notes.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
}

const HARMONICS = new Set([12, 19, 24, 28, 31, 34, 36]);

/**
 * Pianoforte solo: soglia d'attacco più alta di quella generica e via i «fantasmi», cioè le armoniche
 * di una nota più bassa e più forte che sta già suonando. Valori scelti su brani sintetizzati di cui
 * si conoscono le note (vedi README): le note in più calano di dieci volte, quelle giuste restano.
 */
export function pianoNotes(frames: Float32Array, onsets: Float32Array): FoundNote[] {
  const found = outputToNotes(frames, onsets, { onset: 0.65, infer: false, tails: false });
  let from = 0;
  return found.filter((n) => {
    // `found` è in ordine di inizio: le note finite da un pezzo non si riguardano.
    while (from < found.length && found[from][1] < n[0] - 8) from++;
    for (let i = from; i < found.length && found[i][0] <= n[0] + 0.05; i++) {
      const low = found[i];
      if (HARMONICS.has(n[2] - low[2]) && low[1] > n[0] + 0.02 && n[3] < 0.7 * low[3]) return false;
    }
    return true;
  });
}

/** Una nota per volta: vince la più acuta e forte, senza buchi artificiali. */
export function topLine(notes: FoundNote[]): Array<[number, number, number, number]> {
  if (notes.length === 0) return [];
  const step = 0.02;
  const total = Math.floor(Math.max(...notes.map((n) => n[1])) / step) + 2;
  const owner = new Int32Array(total).fill(-1);
  const best = new Float64Array(total).fill(-Infinity);
  notes.forEach(([s, e, p, a], i) => {
    const rank = p / 24 + a;
    const lo = Math.max(0, Math.floor(s / step));
    const hi = Math.max(Math.floor(e / step), lo + 1);
    for (let t = lo; t < hi; t++) {
      if (rank <= best[t]) continue;
      best[t] = rank;
      owner[t] = i;
    }
  });
  const line: Array<[number, number, number, number]> = [];
  for (let t = 0; t < total; ) {
    const i = owner[t];
    let end = t;
    while (end < total && owner[end] === i) end++;
    if (i >= 0 && (end - t) * step >= 0.07) {
      const [s, , p, a] = notes[i];
      const begin = Math.abs(t * step - s) <= step ? s : t * step;
      const last = line[line.length - 1];
      if (last && last[2] === p && begin - last[1] < 0.03 && begin !== s) last[1] = end * step;
      else line.push([begin, end * step, p, Math.round(30 + 90 * Math.min(1, a))]);
    }
    t = end;
  }
  return line;
}
