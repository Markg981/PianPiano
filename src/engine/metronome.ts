import type { Score } from '../music/model';
import { mod } from '../music/pitch';
import { measureAt } from '../music/timeline';

/**
 * Durata di un battito del metronomo, in quarti.
 * Nei tempi composti (6/8, 9/8, 12/8) il battito è la semiminima puntata.
 */
export function clickUnit(timeSig: { beats: number; beatType: number }): number {
  if (timeSig.beatType === 8 && timeSig.beats >= 6 && timeSig.beats % 3 === 0) return 1.5;
  return 4 / timeSig.beatType;
}

/**
 * Vero se il battito cade sul primo tempo di una battuta.
 * Le battute in levare sono allineate alla fine: il loro unico accento "teorico" cade prima dell'inizio.
 * I battiti precedenti l'inizio del brano (conteggio iniziale) usano la prima battuta come riferimento.
 */
export function isAccent(score: Score, beat: number): boolean {
  const m = measureAt(score, Math.max(0, beat));
  const nominal = (m.timeSig.beats * 4) / m.timeSig.beatType;
  if (!(nominal > 0)) return false;
  const anchor = m.start + m.length - nominal;
  const r = mod(beat - anchor, nominal);
  return r < 1e-6 || nominal - r < 1e-6;
}
