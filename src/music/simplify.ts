import type { RawNote } from './midi-file/notate';
import type { ScoreIssue } from './model';
import { lower, tr } from '../i18n';

/** Versioni più facili di un brano già diviso tra le mani: meno note insieme e ritmo più semplice. */

export type Version = 'easy' | 'medium' | 'full';
export const VERSIONS: Version[] = ['easy', 'medium', 'full'];
export const VERSION_LABELS: Record<Version, string> = { easy: tr('Facile'), medium: tr('Media'), full: tr('Completa') };

export function simplifiedIssue(version: Version): ScoreIssue[] {
  if (version === 'full') return [];
  return [{ code: 'simplified', severity: 'info', message: tr('Versione {0}: note e ritmo sono stati ridotti.', lower(VERSION_LABELS[version])) }];
}

const half = (x: number) => Math.round(x * 2) / 2;
/** Griglia della melodia: crome, o semiminime nella versione facile dei brani veloci. */
export const melodyGrid = (version: Version, bpm: number) => (version === 'easy' && bpm > 100 ? Math.round : half);

/** Raggruppa per attacco, in ordine. */
export function byOnset<T extends { onset: number }>(list: T[]): T[][] {
  const groups = new Map<number, T[]>();
  for (const n of list) {
    const g = groups.get(n.onset);
    if (g) g.push(n);
    else groups.set(n.onset, [n]);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g);
}

/** Ogni nota dura fino alla successiva della stessa mano (al massimo `max` battiti). */
export function sustain(groups: RawNote[][], max: number): RawNote[] {
  return groups.flatMap((g, i) => {
    const next = groups[i + 1]?.[0].onset ?? g[0].onset + max;
    return g.map((n) => ({ ...n, end: Math.min(next, n.onset + max, Math.max(n.end, n.onset + 0.5)) }));
  });
}

/** Registrazione così com'è, senza le note che una mano sola non può raggiungere. */
export function playable(notes: RawNote[]): RawNote[] {
  // Oltre la decima una mano non arriva: si tolgono le note più lontane dal lato importante.
  return (['R', 'L'] as const).flatMap((hand) =>
    byOnset(notes.filter((n) => n.hand === hand)).flatMap((g, i, all) => {
      // Un suono staccato prima di una nota vicina non diventa una pausa minuscola da leggere.
      const next = all[i + 1]?.[0].onset ?? Infinity;
      return reach(g, hand, 5, 16).map((n) => (next - n.onset <= 1.1 ? { ...n, end: Math.max(n.end, next) } : n));
    }),
  );
}

export function simplifyHands(
  notes: RawNote[],
  o: {
    version: 'easy' | 'medium';
    /** Lunghezza della battuta in semiminime. */
    barLength: number;
    bpm: number;
    /** Velocity per id, se nota: aiuta a scegliere la nota da tenere. */
    force?: Map<string, number>;
  },
): RawNote[] {
  const easy = o.version === 'easy';
  const out: RawNote[] = [];
  for (const hand of ['R', 'L'] as const) {
    // La sinistra facile suona solo sul primo battito (e a metà battuta in 4/4).
    const grid = (x: number) => {
      if (!easy || hand === 'R') return melodyGrid(o.version, o.bpm)(x);
      const step = o.barLength === 4 ? 2 : o.barLength;
      return Math.floor((x + 0.1) / step) * step;
    };
    const mine = notes.filter((n) => n.hand === hand).map((n) => ({ ...n, onset: Math.max(0, grid(n.onset)) }));
    const groups = byOnset(mine).map((g) => {
      // Attacchi diversi finiti nello stesso punto: conta quello più forte e più lungo.
      const weight = (n: RawNote) => (o.force?.get(n.id) ?? 64) / 64 + Math.min(1.5, n.end - n.onset);
      if (easy) {
        const best =
          hand === 'R'
            ? g.reduce((a, b) => (b.midi / 6 + weight(b) > a.midi / 6 + weight(a) ? b : a))
            : g.reduce((a, b) => (b.midi < a.midi ? b : a));
        return [best];
      }
      return reach(unique(g), hand, 2, 12);
    });
    out.push(...sustain(groups, easy && hand === 'L' ? o.barLength : 4));
  }
  return out;
}

function unique(g: RawNote[]): RawNote[] {
  const seen = new Set<number>();
  return g.filter((n) => !seen.has(n.midi) && seen.add(n.midi));
}

/** Al massimo `count` note entro `span` semitoni, tenendo la melodia (destra) o il basso (sinistra). */
function reach(g: RawNote[], hand: 'R' | 'L', count: number, span: number): RawNote[] {
  const s = [...g].sort((a, b) => (hand === 'R' ? b.midi - a.midi : a.midi - b.midi));
  return s.filter((n) => Math.abs(n.midi - s[0].midi) <= span).slice(0, count);
}
