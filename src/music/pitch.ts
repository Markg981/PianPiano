import type { KeyInfo, Pitch, Step } from './model';

export const STEPS: Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export const STEP_PC: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const IT_NAMES: Record<Step, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

export type NoteNaming = 'it' | 'en';

export function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function pitchToMidi(p: Pitch): number {
  return (p.octave + 1) * 12 + STEP_PC[p.step] + p.alter;
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(mod(midi, 12));
}

function alterSymbol(alter: number): string {
  if (alter === 0) return '';
  if (alter === 1) return '♯';
  if (alter === -1) return '♭';
  if (alter === 2) return '𝄪';
  if (alter === -2) return '𝄫';
  return '';
}

/**
 * Sceglie una grafia per un tasto MIDI. `preferFlats` segue l'armatura del brano.
 * È una scelta di visualizzazione: la valutazione usa sempre il numero MIDI.
 */
export function spellMidi(midi: number, preferFlats = false): Pitch {
  const pc = mod(midi, 12);
  const octave = Math.floor(midi / 12) - 1;
  const sharp: Array<[Step, number]> = [
    ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0],
    ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
  ];
  const flat: Array<[Step, number]> = [
    ['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0],
    ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
  ];
  const [step, alter] = (preferFlats ? flat : sharp)[pc];
  return { step, alter, octave };
}

/** Nome senza ottava: "Do", "Fa♯", "C", "B♭". */
export function pitchClassName(p: Pick<Pitch, 'step' | 'alter'>, naming: NoteNaming): string {
  const base = naming === 'it' ? IT_NAMES[p.step] : p.step;
  return base + alterSymbol(p.alter);
}

export function midiName(midi: number, naming: NoteNaming, preferFlats = false): string {
  return pitchClassName(spellMidi(midi, preferFlats), naming);
}

/**
 * Nome con ottava scientifica (Do centrale = C4). Yamaha e altri produttori usano a volte
 * convenzioni diverse (es. C3 per lo stesso tasto): per questo l'interfaccia mostra sempre
 * anche il numero MIDI accanto al nome.
 */
export function midiNameWithOctave(midi: number, naming: NoteNaming, preferFlats = false): string {
  const p = spellMidi(midi, preferFlats);
  return `${pitchClassName(p, naming)}${p.octave}`;
}

/** Etichetta completa e non ambigua, es. "Do4 (MIDI 60)". */
export function midiLabel(midi: number, naming: NoteNaming): string {
  return `${midiNameWithOctave(midi, naming)} (MIDI ${midi})`;
}

export const MIDDLE_C = 60;

// ---------------------------------------------------------------------------
// Tonalità
// ---------------------------------------------------------------------------

/** Tonica della tonalità maggiore con `fifths` alterazioni in chiave. */
export function majorTonic(fifths: number): Pick<Pitch, 'step' | 'alter'> {
  // Risalendo di quinte da Do: la lettera avanza di 4, il semitono di 7.
  const letter = mod(fifths * 4, 7);
  const pc = mod(fifths * 7, 12);
  const step = STEPS[letter];
  let alter = pc - STEP_PC[step];
  if (alter > 6) alter -= 12;
  if (alter < -6) alter += 12;
  return { step, alter };
}

/** Tonica effettiva (relativa minore se il modo è minore). */
export function keyTonic(key: Pick<KeyInfo, 'fifths' | 'mode'>): Pick<Pitch, 'step' | 'alter'> {
  const major = majorTonic(key.fifths);
  if (key.mode === 'major') return major;
  const letter = mod(STEPS.indexOf(major.step) + 5, 7);
  const pc = mod(STEP_PC[major.step] + major.alter + 9, 12);
  const step = STEPS[letter];
  let alter = pc - STEP_PC[step];
  if (alter > 6) alter -= 12;
  if (alter < -6) alter += 12;
  return { step, alter };
}

export function keyName(key: Pick<KeyInfo, 'fifths' | 'mode'>, naming: NoteNaming): string {
  const tonic = pitchClassName(keyTonic(key), naming);
  if (naming === 'it') return `${tonic} ${key.mode === 'major' ? 'maggiore' : 'minore'}`;
  return `${tonic} ${key.mode === 'major' ? 'major' : 'minor'}`;
}

/** Alterazione prevista dall'armatura per una lettera. */
export function keyAlterFor(step: Step, fifths: number): number {
  const sharpOrder: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const flatOrder: Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
  if (fifths > 0 && sharpOrder.slice(0, fifths).includes(step)) return 1;
  if (fifths < 0 && flatOrder.slice(0, -fifths).includes(step)) return -1;
  return 0;
}

const MAJOR_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_OFFSETS = [0, 2, 3, 5, 7, 8, 10];

export interface ScaleDegree {
  /** Grado 1–7. */
  degree: number;
  /** Alterazione rispetto al grado diatonico: -1, 0, +1. */
  alter: number;
  /** Ottave di distanza dall'ottava di riferimento (0 = stessa ottava della tonica di riferimento). */
  octaveOffset: number;
  /** Etichetta leggibile, es. "3", "♯4", "♭7". */
  label: string;
}

/**
 * Grado della scala per un tasto MIDI. `referenceTonicMidi` è la tonica presa come
 * ottava "senza segni". Se è disponibile la grafia scritta la si usa per decidere
 * tra ♯n e ♭(n+1); altrimenti si preferisce il grado diatonico e poi il diesis.
 */
export function scaleDegree(
  midi: number,
  key: Pick<KeyInfo, 'fifths' | 'mode'>,
  referenceTonicMidi: number,
  written?: Pitch,
): ScaleDegree {
  const tonic = keyTonic(key);
  const tonicPc = mod(STEP_PC[tonic.step] + tonic.alter, 12);
  const offsets = key.mode === 'major' ? MAJOR_OFFSETS : MINOR_OFFSETS;
  const interval = mod(midi - tonicPc, 12);
  const octaveOffset = Math.floor((midi - referenceTonicMidi) / 12);

  let degreeIndex = offsets.indexOf(interval);
  let alter = 0;
  if (written) {
    degreeIndex = mod(STEPS.indexOf(written.step) - STEPS.indexOf(tonic.step), 7);
    alter = interval - offsets[degreeIndex];
    if (alter > 6) alter -= 12;
    if (alter < -6) alter += 12;
  } else if (degreeIndex < 0) {
    const below = offsets.indexOf(mod(interval - 1, 12));
    if (below >= 0) {
      degreeIndex = below;
      alter = 1;
    } else {
      degreeIndex = offsets.indexOf(mod(interval + 1, 12));
      alter = -1;
    }
  }
  const degree = degreeIndex + 1;
  return { degree, alter, octaveOffset, label: `${alterSymbol(alter)}${degree}` };
}

/** Tonica di riferimento per i gradi: la più vicina sotto o uguale alla nota più bassa utile. */
export function referenceTonic(key: Pick<KeyInfo, 'fifths' | 'mode'>, aroundMidi: number): number {
  const tonic = keyTonic(key);
  const tonicPc = mod(STEP_PC[tonic.step] + tonic.alter, 12);
  let t = Math.floor(aroundMidi / 12) * 12 + tonicPc;
  if (t > aroundMidi) t -= 12;
  return t;
}

/** Indicatore d'ottava testuale per i gradi: "" stessa ottava, "↑" sopra, "↓" sotto. */
export function octaveMarker(offset: number): string {
  if (offset === 0) return '';
  const arrow = offset > 0 ? '↑' : '↓';
  return arrow.repeat(Math.min(3, Math.abs(offset)));
}
