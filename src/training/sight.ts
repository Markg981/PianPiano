import { buildScore } from '../content/dsl';
import type { Score } from '../music/model';
import { keyAlterFor, STEPS } from '../music/pitch';
import type { AttemptResult } from '../engine/types';
import { pick, rng, type Rng } from './random';
import { tr } from '../i18n';

/** Lettura a prima vista: frasi sempre nuove, scritte con regole semplici per ogni livello. */

export const SIGHT_LEVELS = [
  tr('Cinque note, mano destra'),
  tr('Cinque note, mano sinistra'),
  tr('Salti di terza e crome'),
  tr('Una mano dopo l’altra'),
  tr('Un diesis o un bemolle in chiave'),
  tr('Due mani: melodia e note lunghe'),
  tr('Note col punto, tutta l’ottava'),
  tr('Due mani, più tonalità'),
] as const;
export const MAX_SIGHT_LEVEL = SIGHT_LEVELS.length;

const RHYTHMS: Record<'plain' | 'eighths' | 'dotted', string[][]> = {
  plain: [['q', 'q', 'q', 'q'], ['h', 'q', 'q'], ['q', 'q', 'h'], ['h', 'h']],
  eighths: [['q', 'e', 'e', 'q', 'q'], ['q', 'q', 'e', 'e', 'q'], ['e', 'e', 'q', 'h'], ['q', 'q', 'q', 'q'], ['h', 'q', 'q']],
  dotted: [['q.', 'e', 'q', 'q'], ['q.', 'e', 'h'], ['q', 'e', 'e', 'q.', 'e'], ['h.', 'q'], ['q', 'q', 'e', 'e', 'q']],
};

/** Nota come numero di gradini bianchi: 28 = Do4. */
const name = (step: number, fifths: number) => {
  const letter = STEPS[((step % 7) + 7) % 7];
  const alter = keyAlterFor(letter, fifths);
  return `${letter}${alter > 0 ? '#' : alter < 0 ? 'b' : ''}${Math.floor(step / 7)}`;
};

/** Una linea che si muove per gradi, resta nell'estensione e si chiude sulla nota finale. */
function line(r: Rng, o: { low: number; high: number; end: number; leap: number; bars: number; rhythm: string[][]; fifths: number }): string[] {
  let at = Math.max(o.low, Math.min(o.high, o.end + pick(r, [0, 2, 4])));
  const bars: string[] = [];
  for (let b = 0; b < o.bars; b++) {
    const last = b === o.bars - 1;
    const shape = last ? ['q', 'q', 'h'] : pick(r, o.rhythm);
    bars.push(
      shape
        .map((d, i) => {
          const final = last && i === shape.length - 1;
          if (final) at = o.end;
          else if (b > 0 || i > 0) {
            const size = r() < 0.25 ? o.leap : 1;
            let dir = r() < 0.5 ? -1 : 1;
            // Verso la fine la linea torna a casa, così l'ultima nota non arriva di salto.
            if (last) dir = at > o.end ? -1 : 1;
            if (at + dir * size > o.high || at + dir * size < o.low) dir = -dir;
            at += dir * size;
          }
          return `${name(at, o.fifths)}:${d}`;
        })
        .join(' '),
    );
  }
  return bars;
}

export function sightPiece(level: number, seed: number): Score {
  const r = rng(seed * 31 + level);
  const l = Math.max(1, Math.min(MAX_SIGHT_LEVEL, Math.round(level)));
  const fifths = l === 5 ? pick(r, [1, -1]) : l === 8 ? pick(r, [2, 1, -1, -2]) : 0;
  // Tonica sul pentagramma: Do4, Sol4, Fa4, Re4, Si♭3.
  const tonic = { 0: 28, 1: 32, [-1]: 31, 2: 29, [-2]: 34 }[fifths] ?? 28;
  const bars = l <= 2 ? 4 : 8;
  const rhythm = l <= 2 ? RHYTHMS.plain : l < 7 ? RHYTHMS.eighths : RHYTHMS.dotted;
  const wide = l >= 7 ? 7 : 4;
  const right = (n: number) => line(r, { low: tonic, high: tonic + wide, end: tonic, leap: l >= 3 ? 2 : 1, bars: n, rhythm, fifths });
  const left = (n: number, slow = false) =>
    line(r, { low: tonic - 7, high: tonic - 3, end: tonic - 7, leap: l >= 3 ? 2 : 1, bars: n, rhythm: slow ? [['h', 'h'], ['w']] : rhythm, fifths });
  const rest = Array<string>(4).fill('r:w');
  let rh: string[] | undefined;
  let lh: string[] | undefined;
  if (l === 2) lh = left(bars);
  else if (l === 4) {
    rh = [...right(4), ...rest];
    lh = [...rest, ...left(4)];
  } else {
    rh = right(bars);
    if (l === 6 || l === 8) lh = left(bars, true);
  }
  return buildScore({
    title: tr('Lettura, livello {0}', l),
    tempo: l <= 2 ? 60 : 66,
    key: { fifths, mode: 'major' },
    rh: rh?.join(' | '),
    lh: lh?.join(' | '),
  });
}

export interface SightState {
  level: number;
  /** Positivo: letture riuscite di fila; negativo: faticose. */
  streak: number;
}

/** Due buone letture di fila fanno salire, due faticose fanno scendere. */
export function afterSight(s: SightState, r: AttemptResult): SightState {
  if (!r.completed || r.expectedNotes === 0) return s;
  const wrong = r.wrongNotes / r.expectedNotes;
  const hit = r.correctNotes / r.expectedNotes;
  const good = r.mode === 'wait' ? wrong <= 0.1 : hit >= 0.85;
  const poor = r.mode === 'wait' ? wrong > 0.35 : hit < 0.6;
  const streak = good ? Math.max(1, s.streak + 1) : poor ? Math.min(-1, s.streak - 1) : 0;
  if (streak >= 2) return { level: Math.min(MAX_SIGHT_LEVEL, s.level + 1), streak: 0 };
  if (streak <= -2) return { level: Math.max(1, s.level - 1), streak: 0 };
  return { ...s, streak };
}
