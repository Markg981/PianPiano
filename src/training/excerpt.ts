import { EPS, snap, type Score, type ScoreNote } from '../music/model';
import type { MeasureLoop } from '../music/timeline';

/**
 * Ritaglia alcune battute come brano a sé: si suona una volta, si conclude e si valuta.
 * I numeri di battuta restano quelli originali.
 */
export function excerpt(score: Score, range: MeasureLoop): Score {
  const start = Math.max(0, Math.min(range.start, score.measures.length - 1));
  const end = Math.max(start, Math.min(range.end, score.measures.length - 1));
  if (start === 0 && end === score.measures.length - 1) return score;
  const from = score.measures[start].start;
  const to = score.measures[end].start + score.measures[end].length;
  const inside = score.notes.filter((n) => n.measureIndex >= start && n.measureIndex <= end);

  // Una nota legata da prima del taglio, qui, va suonata da capo.
  const chainEnd = (n: ScoreNote): number => {
    let at = n.onset + n.duration;
    let last = n;
    while (last.tieStart) {
      const next = inside.find((x) => x.tieStop && x.staff === last.staff && x.midi === last.midi && Math.abs(x.onset - at) < 1e-3);
      if (!next) break;
      last = next;
      at = next.onset + next.duration;
    }
    return at;
  };
  const notes = inside.map((n): ScoreNote => {
    const cutBefore = n.tieStop && Math.abs(n.onset - from) < EPS;
    const cutAfter = n.tieStart && n.onset + n.duration > to - EPS;
    return {
      ...n,
      measureIndex: n.measureIndex - start,
      onset: snap(n.onset - from),
      tieStop: cutBefore ? false : n.tieStop,
      tieStart: cutAfter ? false : n.tieStart,
      soundingDuration: cutBefore ? snap(chainEnd(n) - n.onset) : snap(Math.min(n.soundingDuration, to - n.onset)),
    };
  });
  return {
    ...score,
    measures: score.measures.slice(start, end + 1).map((m, i) => ({ ...m, index: i, start: snap(m.start - from) })),
    notes,
    totalBeats: snap(to - from),
    issues: score.issues.filter((i) => i.severity !== 'sequence'),
  };
}
