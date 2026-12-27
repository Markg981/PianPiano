import type { AttemptResult } from '../engine/types';
import type { HandSelection } from '../music/model';
import { stagePassed } from './learn';

/** Ripasso mirato: i passaggi sbagliati tornano dopo 1, 3, 7… giorni, finché non sono sicuri. */
export interface ReviewItem {
  id: string;
  /** Indici di battuta nel brano intero. */
  start: number;
  end: number;
  hands: HandSelection;
  bpm: number;
  /** Quante volte di fila è andato bene. */
  box: number;
  dueAt: number;
  lastAt: number;
}

export const DAY = 24 * 60 * 60 * 1000;
export const INTERVALS = [1, 3, 7, 16, 35];
const MAX_PER_PIECE = 12;

/** Inizio del giorno locale: un ripasso «di domani» è pronto già al mattino. */
export function dayStart(at: number, plusDays = 0): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + plusDays);
  return d.getTime();
}

/** Aggiunge i passaggi deboli di un tentativo. Quelli già in ripasso ripartono dal primo intervallo. */
export function addMistakes(items: ReviewItem[], r: AttemptResult, now: number, offset = 0): ReviewItem[] {
  let out = [...items];
  for (const p of r.passages.filter((x) => x.score >= 2)) {
    const start = p.startMeasure + offset;
    const end = p.endMeasure + offset;
    const known = out.find((i) => i.hands === r.hands && i.start <= end && start <= i.end);
    const merged = known && Math.max(known.end, end) - Math.min(known.start, start) < 4;
    const item: ReviewItem = {
      id: known?.id ?? `${start}-${end}-${r.hands}`,
      start: merged ? Math.min(known.start, start) : (known?.start ?? start),
      end: merged ? Math.max(known.end, end) : (known?.end ?? end),
      hands: r.hands,
      bpm: p.suggestedBpm,
      box: 0,
      dueAt: dayStart(now, INTERVALS[0]),
      lastAt: now,
    };
    out = known ? out.map((i) => (i === known ? item : i)) : [...out, item];
  }
  return out.sort((a, b) => a.dueAt - b.dueAt).slice(0, MAX_PER_PIECE);
}

/** Esito di un ripasso. Dopo l'ultimo intervallo il passaggio è considerato sicuro ed esce. */
export function afterReview(items: ReviewItem[], id: string, r: AttemptResult, now: number): ReviewItem[] {
  return items.flatMap((i) => {
    if (i.id !== id) return [i];
    if (!stagePassed(r)) return [{ ...i, box: 0, dueAt: dayStart(now, INTERVALS[0]), lastAt: now }];
    const box = i.box + 1;
    return box >= INTERVALS.length ? [] : [{ ...i, box, dueAt: dayStart(now, INTERVALS[box]), lastAt: now }];
  });
}

export const isDue = (i: ReviewItem, now: number): boolean => i.dueAt <= now;
