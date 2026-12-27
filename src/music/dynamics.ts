import { DYNAMIC_LEVELS, EPS, type DynamicLevel, type Score } from './model';

/**
 * Dinamica scritta sullo spartito: i segni (pp … ff) e le forcelle.
 * Qui c'è solo la lettura dello spartito; la misura di come si è suonato è in engine/dynamics.ts.
 */

/** Forza (velocity MIDI) con cui l'app suona ogni segno quando fa ascoltare il brano. */
export const LEVEL_VELOCITY: Record<DynamicLevel, number> = { pp: 34, p: 48, mp: 64, mf: 80, f: 98, ff: 114 };
/** Quanto cresce o cala una forcella che non arriva a un segno scritto. */
const OPEN_HAIRPIN = 22;
/** Senza alcun segno prima: mezzoforte, la dinamica di chi non ha indicazioni. */
const DEFAULT_LEVEL: DynamicLevel = 'mf';

export const rankOf = (level: DynamicLevel) => DYNAMIC_LEVELS.indexOf(level);

export function hasDynamics(score: Score): boolean {
  return !!score.dynamics && (score.dynamics.marks.length > 0 || score.dynamics.hairpins.length > 0);
}

/** Il segno in vigore a un certo battito. */
export function levelAt(score: Score, beat: number): DynamicLevel {
  let level = DEFAULT_LEVEL;
  for (const m of score.dynamics?.marks ?? []) {
    if (m.onset <= beat + EPS) level = m.level;
    else break;
  }
  return level;
}

/** Forza con cui far sentire una nota a questo battito; undefined se lo spartito non ha dinamica. */
export function velocityAt(score: Score, beat: number): number | undefined {
  if (!hasDynamics(score)) return undefined;
  const d = score.dynamics!;
  const base = LEVEL_VELOCITY[levelAt(score, beat)];
  const h = d.hairpins.find((x) => beat >= x.start - EPS && beat < x.end - EPS);
  if (!h) return base;
  const from = LEVEL_VELOCITY[levelAt(score, h.start)];
  const arrival = d.marks.find((m) => m.onset >= h.end - EPS && m.onset <= h.end + EPS);
  const wanted = from + (h.kind === 'cresc' ? OPEN_HAIRPIN : -OPEN_HAIRPIN);
  // Una forcella che porta a un segno incoerente (cresc. verso un piano) segue comunque la sua direzione.
  const to = arrival && (LEVEL_VELOCITY[arrival.level] - from) * (h.kind === 'cresc' ? 1 : -1) > 0 ? LEVEL_VELOCITY[arrival.level] : wanted;
  const x = Math.min(1, Math.max(0, (beat - h.start) / Math.max(EPS, h.end - h.start)));
  return Math.round(Math.min(124, Math.max(20, from + (to - from) * x)));
}

export interface DynamicRegion {
  start: number;
  end: number;
  level: DynamicLevel;
}

/**
 * Tratti a dinamica costante, uno per ogni segno: dal segno al successivo, esclusi i battiti
 * coperti da una forcella (lì la forza sta cambiando e non c'è un valore da confrontare).
 */
export function dynamicRegions(score: Score): DynamicRegion[] {
  const marks = score.dynamics?.marks ?? [];
  const hairpins = score.dynamics?.hairpins ?? [];
  const out: DynamicRegion[] = [];
  marks.forEach((m, i) => {
    let end = marks[i + 1]?.onset ?? score.totalBeats;
    const h = hairpins.find((x) => x.start >= m.onset - EPS && x.start < end - EPS);
    if (h) end = Math.min(end, h.start);
    if (end > m.onset + EPS) out.push({ start: m.onset, end, level: m.level });
  });
  return out;
}
