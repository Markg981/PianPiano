import { pick, rng } from './random';
import { tr } from '../i18n';

/** Esercizi d'orecchio. Le note si cercano sulla tastiera; per gli accordi si risponde a scelta. */
export type EarKind = 'higher' | 'note' | 'echo' | 'chord';

export interface EarQuestion {
  kind: EarKind;
  /** Note da ascoltare: [altezze suonate insieme, inizio in secondi, durata]. */
  play: Array<{ midis: number[]; at: number; dur: number }>;
  /** Note da ripetere, in ordine. */
  answer: number[];
  choices?: string[];
  correct?: number;
}

export const EAR_KINDS: Array<{ kind: EarKind; title: string; text: string }> = [
  { kind: 'note', title: tr('Ritrova la nota'), text: tr('Ascolti un Do e poi un’altra nota: ritrovala sulla tastiera.') },
  { kind: 'echo', title: tr('Ripeti la frase'), text: tr('Ascolti poche note di fila e le risuoni nello stesso ordine.') },
  { kind: 'chord', title: tr('Maggiore o minore?'), text: tr('Ascolti un accordo e dici di che tipo è.') },
  { kind: 'higher', title: tr('Più acuto o più grave?'), text: tr('Due suoni: il secondo sale o scende?') },
];

export const MAX_EAR_LEVEL = 5;
/** Note tra cui scegliere: a ogni livello se ne aggiungono. */
const POOLS = [[0, 4, 7], [0, 2, 4, 5, 7], [0, 2, 4, 5, 7, 9, 11, 12], [-5, -3, -1, 0, 2, 4, 5, 7, 9, 11, 12], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]];

export function earQuestion(kind: EarKind, level: number, seed: number): EarQuestion {
  const r = rng(seed);
  const l = Math.max(1, Math.min(MAX_EAR_LEVEL, level));
  const pool = POOLS[l - 1].map((n) => 60 + n);
  if (kind === 'higher') {
    const gap = pick(r, [[12, 14, 16], [7, 9, 12], [4, 5, 7], [2, 3, 4], [1, 2]][l - 1]);
    const up = r() < 0.5;
    const first = 60 + Math.floor(r() * 8) + (up ? 0 : gap);
    const second = first + (up ? gap : -gap);
    return { kind, play: [{ midis: [first], at: 0, dur: 0.8 }, { midis: [second], at: 1, dur: 0.8 }], answer: [], choices: [tr('Sale'), tr('Scende')], correct: up ? 0 : 1 };
  }
  if (kind === 'chord') {
    const types: Array<[string, number[]]> = [[tr('Maggiore'), [0, 4, 7]], [tr('Minore'), [0, 3, 7]], [tr('Diminuito'), [0, 3, 6]], [tr('Settima'), [0, 4, 7, 10]]];
    const n = l <= 2 ? 2 : l === 3 ? 3 : 4;
    const correct = Math.floor(r() * n);
    const root = 55 + Math.floor(r() * 10);
    const midis = types[correct][1].map((x) => root + x);
    const play = [{ midis, at: 0, dur: 1.6 }];
    // Ai primi livelli l'accordo si sente anche nota per nota.
    if (l <= 2) midis.forEach((m, i) => play.push({ midis: [m], at: 2 + i * 0.5, dur: 0.5 }));
    return { kind, play, answer: [], choices: types.slice(0, n).map(([t]) => t), correct };
  }
  if (kind === 'echo') {
    const length = Math.min(6, l + 2);
    const sorted = [...pool].sort((a, b) => a - b);
    let i = sorted.indexOf(60);
    const notes = [sorted[i]];
    while (notes.length < length) {
      const step = pick(r, l === 1 ? [-1, 1] : [-2, -1, 1, 2]);
      i = Math.max(0, Math.min(sorted.length - 1, i + step));
      if (sorted[i] !== notes[notes.length - 1]) notes.push(sorted[i]);
    }
    return { kind, play: notes.map((m, k) => ({ midis: [m], at: k * 0.6, dur: 0.55 })), answer: notes };
  }
  const note = pick(r, pool);
  return { kind, play: [{ midis: [60], at: 0, dur: 0.8 }, { midis: [note], at: 1.1, dur: 1 }], answer: [note] };
}

/** Livello dopo un giro di domande: sale con l'80%, scende sotto il 40%. */
export function afterEar(level: number, right: number, asked: number): number {
  if (asked === 0) return level;
  const share = right / asked;
  return Math.max(1, Math.min(MAX_EAR_LEVEL, level + (share >= 0.8 ? 1 : share < 0.4 ? -1 : 0)));
}
