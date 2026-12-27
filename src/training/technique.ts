import { buildScore } from '../content/dsl';
import type { Hand, Score } from '../music/model';
import { keyAlterFor, keyTonic, pitchClassName, spellMidi, STEP_PC, STEPS } from '../music/pitch';
import { tr } from '../i18n';

/** Scale, accordi e arpeggi con la diteggiatura d'uso. */
export type TechniqueKind = 'scale' | 'chords' | 'arpeggio';
export interface TechniqueKey {
  id: string;
  fifths: number;
  mode: 'major' | 'minor';
}

export const TECHNIQUE_KEYS: TechniqueKey[] = [
  { id: 'C', fifths: 0, mode: 'major' }, { id: 'G', fifths: 1, mode: 'major' }, { id: 'F', fifths: -1, mode: 'major' },
  { id: 'D', fifths: 2, mode: 'major' }, { id: 'Am', fifths: 0, mode: 'minor' }, { id: 'Em', fifths: 1, mode: 'minor' },
  { id: 'Dm', fifths: -1, mode: 'minor' }, { id: 'A', fifths: 3, mode: 'major' }, { id: 'E', fifths: 4, mode: 'major' },
  { id: 'Bb', fifths: -2, mode: 'major' }, { id: 'Eb', fifths: -3, mode: 'major' },
];

const STANDARD = { R: [1, 2, 3, 1, 2, 3, 4, 5], L: [5, 4, 3, 2, 1, 3, 2, 1] };
const SPECIAL: Record<string, { R: number[]; L: number[] }> = {
  F: { R: [1, 2, 3, 4, 1, 2, 3, 4], L: STANDARD.L },
  Bb: { R: [4, 1, 2, 3, 1, 2, 3, 4], L: [3, 2, 1, 4, 3, 2, 1, 3] },
  Eb: { R: [3, 1, 2, 3, 4, 1, 2, 3], L: [3, 2, 1, 4, 3, 2, 1, 3] },
};

function degreeName(key: TechniqueKey, tonicOctave: number, degree: number): string {
  const tonic = keyTonic(key);
  const step = STEPS.indexOf(tonic.step) + degree;
  const letter = STEPS[((step % 7) + 7) % 7];
  const alter = keyAlterFor(letter, key.fifths);
  return `${letter}${alter > 0 ? '#' : alter < 0 ? 'b' : ''}${tonicOctave + Math.floor(step / 7)}`;
}

/** Ottava della tonica: destra attorno al Do centrale, sinistra un'ottava sotto. */
function octaveOf(key: TechniqueKey, hand: Hand): number {
  const pc = STEP_PC[keyTonic(key).step];
  return (hand === 'R' ? 4 : 3) - (pc >= 9 ? 1 : 0);
}

function handLine(kind: TechniqueKind, key: TechniqueKey, hand: Hand): string {
  const o = octaveOf(key, hand);
  const n = (d: number, finger?: number) => degreeName(key, o, d) + (finger ? `@${finger}` : '');
  const blackStart = key.id === 'Bb' || key.id === 'Eb';
  if (kind === 'scale') {
    const f = (SPECIAL[key.id] ?? STANDARD)[hand];
    const up = [0, 1, 2, 3, 4, 5, 6, 7].map((d) => `${n(d, f[d])}:q`);
    const down = [6, 5, 4, 3, 2, 1].map((d) => `${n(d, f[d])}:q`);
    const all = [...up, ...down, `${n(0, f[0])}:h`];
    return [all.slice(0, 4), all.slice(4, 8), all.slice(8, 12), all.slice(12)].map((b) => b.join(' ')).join(' | ');
  }
  if (kind === 'arpeggio') {
    const f = blackStart ? [] : hand === 'R' ? [1, 2, 3, 5] : [5, 4, 2, 1];
    const up = [0, 2, 4, 7].map((d, i) => `${n(d, f[i])}:q`);
    const down = `${n(4, f[2])}:q ${n(2, f[1])}:q ${n(0, f[0])}:h`;
    return [up.join(' '), down, up.join(' '), down].join(' | ');
  }
  // Accordo e rivolti: posizione fondamentale, primo, secondo, e ritorno.
  const shapes: Array<[number[], number[], number[]]> = [
    [[0, 2, 4], [1, 3, 5], [5, 3, 1]],
    [[2, 4, 7], [1, 2, 5], [5, 3, 1]],
    [[4, 7, 9], [1, 3, 5], [5, 2, 1]],
  ];
  const chord = (i: number, d: string) => {
    const [degrees, r, l] = shapes[i];
    return `${degrees.map((x, k) => n(x, (hand === 'R' ? r : l)[k])).join('+')}:${d}`;
  };
  return [`${chord(0, 'h')} ${chord(1, 'h')}`, `${chord(2, 'h')} ${chord(1, 'h')}`, chord(0, 'w')].join(' | ');
}

export const TECHNIQUE_LABELS: Record<TechniqueKind, string> = { scale: tr('Scala'), chords: tr('Accordo e rivolti'), arpeggio: tr('Arpeggio') };

export function techniqueScore(kind: TechniqueKind, key: TechniqueKey, hands: Hand | 'both', bpm: number): Score {
  return buildScore({
    title: TECHNIQUE_LABELS[kind],
    tempo: bpm,
    key: { fifths: key.fifths, mode: key.mode },
    rh: hands === 'L' ? undefined : handLine(kind, key, 'R'),
    lh: hands === 'R' ? undefined : handLine(kind, key, 'L'),
  });
}

export const START_BPM = 60;
export const GOAL_BPM = 120;
export const techniqueId = (kind: TechniqueKind, key: TechniqueKey, hands: Hand | 'both') => `${kind}:${key.id}:${hands}`;

/** Prossimo esercizio da proporre: il primo della lista non ancora sicuro. */
export function suggestTechnique(best: Record<string, number>): { kind: TechniqueKind; key: TechniqueKey; hands: Hand | 'both' } {
  for (const key of TECHNIQUE_KEYS) {
    for (const kind of ['scale', 'chords', 'arpeggio'] as const) {
      for (const hands of ['R', 'L', 'both'] as const) {
        if ((best[techniqueId(kind, key, hands)] ?? 0) < START_BPM + 12) return { kind, key, hands };
      }
    }
  }
  return { kind: 'scale', key: TECHNIQUE_KEYS[0], hands: 'both' };
}

export function chordName(root: number, minor: boolean, naming: 'it' | 'en', flats = false): string {
  return `${pitchClassName(spellMidi(60 + root, flats), naming)}${minor ? 'm' : ''}`;
}
