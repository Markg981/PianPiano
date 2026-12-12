import type { HandSelection, Score } from './model';
import { handOfStaff } from './timeline';

/** Estensione di uno strumento in numeri MIDI (estremi inclusi). */
export interface KeyRange {
  lowest: number;
  highest: number;
}

export interface RangeCheck {
  /** true = "suonabile sul tuo strumento"; false = "richiede tasti fuori estensione". */
  fits: boolean;
  pieceLow: number | null;
  pieceHigh: number | null;
  /** Altezze (MIDI, senza ripetizioni) sotto e sopra l'estensione. */
  below: number[];
  above: number[];
  /** Numero di note del brano che cadono fuori estensione. */
  outOfRangeNotes: number;
  /**
   * Trasposizione (in semitoni) che renderebbe il brano suonabile, oppure null.
   * È solo una proposta: non viene mai applicata senza conferma dell'utente.
   */
  suggestion: number | null;
}

export function keyCount(range: KeyRange): number {
  return range.highest - range.lowest + 1;
}

export function inRange(midi: number, range: KeyRange): boolean {
  return midi >= range.lowest && midi <= range.highest;
}

/**
 * Cerca la trasposizione più piccola che porta [low, high] dentro l'estensione.
 * A parità di validità preferisce le ottave intere, che non cambiano tonalità.
 */
export function suggestTransposition(low: number, high: number, range: KeyRange, maxSemitones = 36): number | null {
  if (low >= range.lowest && high <= range.highest) return 0;
  const valid = (n: number) => low + n >= range.lowest && high + n <= range.highest;
  for (let oct = 12; oct <= maxSemitones; oct += 12) {
    if (valid(-oct)) return -oct;
    if (valid(oct)) return oct;
  }
  for (let n = 1; n < 12; n++) {
    if (valid(-n)) return -n;
    if (valid(n)) return n;
  }
  return null;
}

export function checkRange(score: Score, range: KeyRange, hands: HandSelection = 'both'): RangeCheck {
  let low = Infinity;
  let high = -Infinity;
  const below = new Set<number>();
  const above = new Set<number>();
  let outOfRangeNotes = 0;
  for (const n of score.notes) {
    if (n.rest || n.midi === undefined || n.tieStop) continue;
    if (hands !== 'both' && handOfStaff(score, n.staff) !== hands) continue;
    low = Math.min(low, n.midi);
    high = Math.max(high, n.midi);
    if (n.midi < range.lowest) {
      below.add(n.midi);
      outOfRangeNotes++;
    } else if (n.midi > range.highest) {
      above.add(n.midi);
      outOfRangeNotes++;
    }
  }
  if (!Number.isFinite(low)) {
    return { fits: true, pieceLow: null, pieceHigh: null, below: [], above: [], outOfRangeNotes: 0, suggestion: null };
  }
  const fits = outOfRangeNotes === 0;
  const suggestion = fits ? null : suggestTransposition(low, high, range);
  return {
    fits,
    pieceLow: low,
    pieceHigh: high,
    below: [...below].sort((a, b) => a - b),
    above: [...above].sort((a, b) => a - b),
    outOfRangeNotes,
    suggestion: suggestion === 0 ? null : suggestion,
  };
}
