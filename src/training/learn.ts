import { roundBpm } from '../engine/passages';
import type { AttemptResult, PracticeMode } from '../engine/types';
import type { HandSelection, Score } from '../music/model';
import { handOfStaff, type MeasureLoop } from '../music/timeline';
import type { AidLevel } from './aids';
import { tr } from '../i18n';

/** «Impara a pezzi»: divide un brano in frasi e ne ricava un percorso, dal facile all'intero. */

/** Confini naturali: note lunghe e pause a fine battuta. Frasi da due a quattro battute. */
export function splitPhrases(score: Score): MeasureLoop[] {
  const count = score.measures.length;
  if (count <= 4) return [{ start: 0, end: count - 1 }];
  const rest = score.measures.map((m) => {
    const lead = score.notes.filter((n) => n.measureIndex === m.index && !n.rest && !n.tieStop && handOfStaff(score, n.staff) === 'R');
    const all = lead.length ? lead : score.notes.filter((n) => n.measureIndex === m.index && !n.rest && !n.tieStop);
    if (all.length === 0) return 1;
    // Quanto silenzio, o nota tenuta, c'è dopo l'ultimo attacco della battuta.
    return (m.start + m.length - Math.max(...all.map((n) => n.onset))) / m.length;
  });
  // Programmazione dinamica: si premia la chiusura su un respiro e la frase di quattro battute.
  const best: number[] = [0];
  const from: number[] = [0];
  for (let end = 1; end <= count; end++) {
    best[end] = -Infinity;
    for (let size = 1; size <= Math.min(4, end); size++) {
      const shape = size === 4 ? 0.5 : size === 2 ? 0.2 : size === 3 ? 0 : -1.5;
      const value = best[end - size] + rest[end - 1] + shape * 1.2 - 0.4;
      if (value > best[end]) {
        best[end] = value;
        from[end] = end - size;
      }
    }
  }
  const out: MeasureLoop[] = [];
  for (let end = count; end > 0; end = from[end]) out.unshift({ start: from[end], end: end - 1 });
  return out;
}

export interface LearnStage {
  id: string;
  phrase: number | null;
  range: MeasureLoop;
  hands: HandSelection;
  mode: PracticeMode;
  bpm: number;
  aid: AidLevel;
  title: string;
}

export function learnStages(score: Score, twoHands: boolean): LearnStage[] {
  const phrases = splitPhrases(score);
  const slow = roundBpm(score.tempoBpm * 0.6);
  const mid = roundBpm(score.tempoBpm * 0.8);
  const out: LearnStage[] = [];
  phrases.forEach((range, i) => {
    const add = (key: string, title: string, s: Pick<LearnStage, 'hands' | 'mode' | 'bpm' | 'aid'>) =>
      out.push({ id: `${range.start}-${range.end}:${key}`, phrase: i, range, title, ...s });
    if (twoHands) {
      // Una mano che in questa frase tace non ha una tappa sua.
      const plays = (hand: 'R' | 'L') =>
        score.notes.some((n) => !n.rest && n.measureIndex >= range.start && n.measureIndex <= range.end && handOfStaff(score, n.staff) === hand);
      const both = plays('R') && plays('L');
      if (plays('R')) add('R', tr('Mano destra'), { hands: 'R', mode: 'wait', bpm: slow, aid: 0 });
      if (plays('L')) add('L', tr('Mano sinistra'), { hands: 'L', mode: 'wait', bpm: slow, aid: 0 });
      if (both) add('both', tr('Mani insieme, senza fretta'), { hands: 'both', mode: 'wait', bpm: slow, aid: 1 });
    } else {
      add('notes', tr('Trova le note'), { hands: 'both', mode: 'wait', bpm: slow, aid: 0 });
    }
    add('slow', tr('A tempo, lento'), { hands: 'both', mode: 'timed', bpm: slow, aid: 1 });
    if (i > 0) {
      const joined = { start: phrases[i - 1].start, end: range.end };
      out.push({ id: `${joined.start}-${joined.end}:join`, phrase: i, range: joined, hands: 'both', mode: 'timed', bpm: slow, aid: 1, title: tr('Unisci alla frase prima') });
    }
  });
  const whole = { start: 0, end: score.measures.length - 1 };
  const end = (key: string, title: string, bpm: number, aid: AidLevel) =>
    out.push({ id: `all:${key}`, phrase: null, range: whole, hands: 'both', mode: 'timed', bpm, aid, title });
  end('mid', tr('Tutto il brano, con calma'), mid, 1);
  end('full', tr('Tutto il brano, alla sua velocità'), roundBpm(score.tempoBpm), 1);
  end('score', tr('Tutto il brano, solo con lo spartito'), mid, 3);
  return out;
}

/** Tappa superata: note quasi tutte giuste; a tempo, anche la maggior parte degli attacchi. */
export function stagePassed(r: AttemptResult): boolean {
  if (!r.completed || r.expectedNotes === 0) return false;
  if (r.mode === 'wait') return r.wrongNotes / r.expectedNotes <= 0.15;
  return r.correctNotes / r.expectedNotes >= 0.85 && r.onTime / Math.max(1, r.correctNotes) >= 0.6 && r.wrongNotes / r.expectedNotes <= 0.2;
}
