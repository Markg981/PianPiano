import { buildScore, type PieceSpec } from '../content/dsl';
import type { Exercise, Lesson } from '../content/lessons';
import type { Hand, Score } from '../music/model';
import { checkRange, inRange, keyCount, type KeyRange } from '../music/range';
import { transposeScore } from '../music/transpose';
import type { InstrumentProfile, KeyAction } from './profile';

/**
 * Adatta lezioni ed esercizi alla tastiera di chi studia.
 *
 * Regola: lo spartito non cambia mai. Una lezione sulla chiave di basso deve mostrare la chiave di
 * basso anche a chi ha 25 tasti; cambia soltanto dove si suona, di ottave intere. Se due mani non
 * ci stanno insieme si studiano una alla volta. Una trasposizione di pochi semitoni qui non si
 * propone: cambierebbe la tonalità, che spesso è proprio l'argomento della lezione.
 */
export type Fit =
  /** Si suona com'è scritta. */
  | { kind: 'whole' }
  /** Si suona `shift` semitoni più in là (sempre ottave intere). */
  | { kind: 'octave'; shift: number }
  /** Una mano alla volta, ciascuna con il suo spostamento. */
  | { kind: 'hands'; shifts: Record<Hand, number> }
  /** Pochissimi tasti: ogni nota che manca va nell'ottava più vicina che c'è, una mano alla volta se sono due. */
  | { kind: 'fold'; hands: boolean }
  /** Serve un tasto preciso che questa tastiera non ha (il Do centrale). */
  | { kind: 'screen' };

const ORDER: Record<Fit['kind'], number> = { whole: 0, octave: 1, hands: 2, fold: 3, screen: 4 };
const SHIFTS = [0, 12, -12, 24, -24, 36, -36];

/** Lo spostamento d'ottava più piccolo che fa entrare tutte le note, o null. */
export function octaveShift(midis: number[], range: KeyRange): number | null {
  return SHIFTS.find((s) => midis.every((m) => inRange(m + s, range))) ?? null;
}
const midisOf = (score: Score): number[] => {
  const c = checkRange(score, { lowest: 0, highest: 127 });
  return c.pieceLow === null || c.pieceHigh === null ? [] : [c.pieceLow, c.pieceHigh];
};

/**
 * Dove suonare ogni nota quando nemmeno un'ottava più in là ci stanno tutte: si sposta l'insieme
 * dove ne entrano di più, e le altre vanno nell'ottava più vicina. Servono almeno dodici tasti.
 */
export function foldMap(midis: number[], range: KeyRange): (midi: number) => number {
  const inside = (s: number) => midis.filter((m) => inRange(m + s, range)).length;
  const shift = SHIFTS.reduce((best, s) => (inside(s) > inside(best) ? s : best), 0);
  return (midi) => {
    let m = midi + shift;
    while (m < range.lowest) m += 12;
    while (m > range.highest) m -= 12;
    return m;
  };
}
/** Le note dentro i tasti che ci sono; nomi, durate e tonalità restano quelli scritti. */
export function folded(score: Score, range: KeyRange): Score {
  const to = foldMap(score.notes.flatMap((n) => (n.rest || n.midi === undefined ? [] : [n.midi])), range);
  return {
    ...score,
    notes: score.notes.map((n) => {
      if (n.rest || n.midi === undefined) return n;
      const midi = to(n.midi);
      return midi === n.midi ? n : { ...n, midi, pitch: n.pitch && { ...n.pitch, octave: n.pitch.octave + (midi - n.midi) / 12 } };
    }),
  };
}
/** Un brano o un suo ritaglio sulla tastiera di chi studia, con lo spartito da mostrare se cambia. */
export function adapted(score: Score, range: KeyRange): { play: Score; written?: Score; fit: Fit } {
  const fit = fitScore(score, range);
  if (fit.kind === 'whole') return { play: score, fit };
  return { play: fit.kind === 'octave' ? moved(score, fit.shift) : folded(score, range), written: score, fit };
}

/** `solo` costruisce la parte di una mano sola; senza, le mani separate non si propongono. */
export function fitScore(score: Score, range: KeyRange, solo?: (hand: Hand) => Score): Fit {
  const shift = octaveShift(midisOf(score), range);
  if (shift === 0) return { kind: 'whole' };
  if (shift !== null) return { kind: 'octave', shift };
  if (solo) {
    const R = octaveShift(midisOf(solo('R')), range);
    const L = octaveShift(midisOf(solo('L')), range);
    if (R !== null && L !== null) return { kind: 'hands', shifts: { R, L } };
  }
  return { kind: 'fold', hands: solo !== undefined };
}

/** Le stesse note, di ottave intere più in là. Non è una «versione trasposta»: la tonalità è la stessa. */
export const moved = (score: Score, shift: number): Score => (shift === 0 ? score : { ...transposeScore(score, shift), transposedBy: score.transposedBy });

/** La parte di una mano di un esercizio scritto a due mani; undefined se ne usa una sola. */
export const soloOf = (spec: PieceSpec): ((hand: Hand) => Score) | undefined =>
  spec.rh && spec.lh ? (hand) => buildScore({ ...spec, ...(hand === 'R' ? { lh: undefined } : { rh: undefined }) }) : undefined;

function fitExercise(e: Exercise, range: KeyRange): Fit {
  // Nel ritmo vale qualunque tasto.
  if (e.kind === 'rhythm') return { kind: 'whole' };
  if (e.kind === 'find') return e.targets.every((t) => t.accept.midi === undefined || inRange(t.accept.midi, range)) ? { kind: 'whole' } : { kind: 'screen' };
  return fitScore(buildScore(e.spec), range, soloOf(e.spec));
}

/** Come si studia una lezione su questa tastiera: conta il caso più scomodo tra esercizio e verifica. */
export function lessonFit(lesson: Pick<Lesson, 'exercise' | 'check'>, range: KeyRange): Fit {
  const [a, b] = [fitExercise(lesson.exercise, range), fitExercise(lesson.check, range)];
  return ORDER[b.kind] > ORDER[a.kind] ? b : a;
}

/* ---- tipo di tastiera ---- */

export interface Traits {
  action: KeyAction;
  /** Suona più piano o più forte secondo il tocco. */
  touch: boolean;
  pedal: boolean;
  keys: number;
  /** Lo ha detto l'allievo (o il modello): altrimenti è una supposizione e non si danno consigli. */
  known: boolean;
}

/** Valori di partenza per tipo: si possono correggere uno a uno. */
export const ACTION_DEFAULTS: Record<KeyAction, { touch: boolean; pedal: boolean }> = {
  mini: { touch: false, pedal: false },
  light: { touch: true, pedal: false },
  semi: { touch: true, pedal: false },
  weighted: { touch: true, pedal: true },
  acoustic: { touch: true, pedal: true },
  organ: { touch: false, pedal: false },
};
/** Supposizione dal numero di tasti, per gli strumenti salvati prima che il tipo esistesse. */
export const guessAction = (keys: number): KeyAction => (keys >= 85 ? 'weighted' : 'light');

export function traitsOf(instrument: InstrumentProfile | null, range: KeyRange): Traits {
  const keys = keyCount(range);
  const action = instrument?.action ?? guessAction(keys);
  const d = ACTION_DEFAULTS[action];
  return { action, touch: instrument?.touch ?? d.touch, pedal: instrument?.pedal ?? d.pedal, keys, known: instrument?.action !== undefined };
}

/* ---- orientarsi sulla tastiera vera ---- */

/** Quale Do è quello centrale, contando da sinistra (1 = il primo); null se non c'è. */
export function middleCOrdinal(range: KeyRange): number | null {
  if (!inRange(60, range)) return null;
  const first = Math.ceil(range.lowest / 12) * 12;
  return (60 - first) / 12 + 1;
}
/** Quanti gruppi completi di due e di tre tasti neri ci sono. */
export function blackGroups(range: KeyRange): { two: number; three: number } {
  let two = 0;
  let three = 0;
  for (let c = 0; c <= 120; c += 12) {
    if (inRange(c + 1, range) && inRange(c + 3, range)) two++;
    if (inRange(c + 6, range) && inRange(c + 10, range)) three++;
  }
  return { two, three };
}

/** Il brano rientra nei tasti, com'è scritto o con la trasposizione già accettata dall'allievo. */
export const playableOn = (piece: { score: Score }, range: KeyRange, transposition = 0): boolean =>
  midisOf(piece.score).every((m) => inRange(m + transposition, range));
