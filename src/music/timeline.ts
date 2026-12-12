import {
  EPS,
  TICKS_PER_BEAT,
  type Hand,
  type HandSelection,
  type Measure,
  type PracticeStep,
  type Score,
  type ScoreNote,
} from './model';

/**
 * Linea temporale della pratica: un passo per ogni attacco (nota o accordo) e per ogni
 * pausa "vera", cioè durante la quale nessuna nota della selezione sta suonando.
 * È l'unica sequenza usata da tastiera guidata, cursore sullo spartito e valutazione.
 */

export function handOfStaff(score: Score, staff: number): Hand {
  return score.staves.find((s) => s.staff === staff)?.hand ?? (staff === 1 ? 'R' : 'L');
}

export function hasBothHands(score: Score): boolean {
  const hands = new Set(score.staves.map((s) => s.hand));
  const used = new Set(score.notes.filter((n) => !n.rest).map((n) => handOfStaff(score, n.staff)));
  return hands.has('R') && hands.has('L') && used.has('R') && used.has('L');
}

function stepKey(onset: number): number {
  return Math.round(onset * TICKS_PER_BEAT);
}

export function buildSteps(score: Score, hands: HandSelection = 'both'): PracticeStep[] {
  const selected = score.notes.filter((n) => hands === 'both' || handOfStaff(score, n.staff) === hands);
  const attacks = selected.filter((n) => !n.rest && !n.tieStop && n.midi !== undefined);

  const groups = new Map<number, ScoreNote[]>();
  for (const n of attacks) {
    const k = stepKey(n.onset);
    const g = groups.get(k);
    if (g) g.push(n);
    else groups.set(k, [n]);
  }

  // Intervalli in cui una nota selezionata sta suonando.
  const sounding = attacks
    .map((n) => ({ start: n.onset, end: n.onset + n.soundingDuration }))
    .sort((a, b) => a.start - b.start);
  const isSounding = (t: number) => sounding.some((s) => s.start <= t + EPS && s.end > t + EPS);

  const restKeys = new Map<number, ScoreNote[]>();
  for (const n of selected) {
    if (!n.rest) continue;
    const k = stepKey(n.onset);
    if (groups.has(k) || isSounding(n.onset)) continue;
    const g = restKeys.get(k);
    if (g) g.push(n);
    else restKeys.set(k, [n]);
  }

  const raw: Array<{ key: number; notes: ScoreNote[]; isRest: boolean }> = [
    ...[...groups.entries()].map(([key, notes]) => ({ key, notes, isRest: false })),
    ...[...restKeys.entries()].map(([key, notes]) => ({ key, notes, isRest: true })),
  ].sort((a, b) => a.key - b.key);

  const steps: PracticeStep[] = raw.map((g, index) => {
    const onset = g.key / TICKS_PER_BEAT;
    const measure = measureAt(score, onset);
    const handsMap: Record<number, Hand> = {};
    const fingerings: Record<number, number> = {};
    const midis: number[] = [];
    if (!g.isRest) {
      for (const n of g.notes) {
        const midi = n.midi!;
        if (!midis.includes(midi)) midis.push(midi);
        handsMap[midi] = handOfStaff(score, n.staff);
        if (n.fingering) fingerings[midi] = n.fingering;
      }
      midis.sort((a, b) => a - b);
    }
    return {
      id: `t${g.key}`,
      index,
      onset,
      measureIndex: measure.index,
      measureNumber: measure.number,
      midis,
      noteIds: g.notes.map((n) => n.id),
      isRest: g.isRest,
      duration: 0,
      hands: handsMap,
      fingerings,
    };
  });
  steps.forEach((s, i) => {
    const next = steps[i + 1];
    s.duration = Math.max(0, (next ? next.onset : score.totalBeats) - s.onset);
  });
  return steps;
}

/** Battuta che contiene il battito indicato. */
export function measureAt(score: Score, beat: number): Measure {
  const ms = score.measures;
  let lo = 0;
  let hi = ms.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ms[mid].start <= beat + EPS) lo = mid;
    else hi = mid - 1;
  }
  return ms[lo];
}

/** Intervallo di battute in loop (indici 0-based, estremi inclusi). */
export interface MeasureLoop {
  start: number;
  end: number;
}

export function normalizeLoop(score: Score, loop: MeasureLoop | null): MeasureLoop | null {
  if (!loop) return null;
  const last = score.measures.length - 1;
  const a = Math.max(0, Math.min(last, Math.round(loop.start)));
  const b = Math.max(0, Math.min(last, Math.round(loop.end)));
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

export function loopBeats(score: Score, loop: MeasureLoop | null): { start: number; end: number } {
  if (!loop) return { start: 0, end: score.totalBeats };
  const s = score.measures[loop.start];
  const e = score.measures[loop.end];
  return { start: s.start, end: e.start + e.length };
}

/** Indici (inclusi) dei passi compresi nell'intervallo di battiti, o null se non ce ne sono. */
export function stepBounds(
  steps: PracticeStep[],
  range: { start: number; end: number },
): { first: number; last: number } | null {
  let first = -1;
  let last = -1;
  for (const s of steps) {
    if (s.onset >= range.start - EPS && s.onset < range.end - EPS) {
      if (first < 0) first = s.index;
      last = s.index;
    }
  }
  return first < 0 ? null : { first, last };
}

/** Primo passo con attacco uguale o successivo al battito indicato. */
export function stepIndexAtOrAfter(steps: PracticeStep[], beat: number): number {
  for (const s of steps) if (s.onset >= beat - EPS) return s.index;
  return steps.length;
}

/** Ultimo passo con attacco precedente o uguale al battito indicato (-1 se nessuno). */
export function stepIndexAtOrBefore(steps: PracticeStep[], beat: number): number {
  let idx = -1;
  for (const s of steps) {
    if (s.onset <= beat + EPS) idx = s.index;
    else break;
  }
  return idx;
}

export function midiRangeOf(score: Score, hands: HandSelection = 'both'): { low: number; high: number } | null {
  let low = Infinity;
  let high = -Infinity;
  for (const n of score.notes) {
    if (n.rest || n.midi === undefined) continue;
    if (hands !== 'both' && handOfStaff(score, n.staff) !== hands) continue;
    low = Math.min(low, n.midi);
    high = Math.max(high, n.midi);
  }
  return Number.isFinite(low) ? { low, high } : null;
}

/** Numero di attacchi (note singole) attesi in un insieme di passi. */
export function countExpectedNotes(steps: PracticeStep[]): number {
  return steps.reduce((sum, s) => sum + s.midis.length, 0);
}

export function durationSeconds(score: Score, bpm = score.tempoBpm): number {
  return (score.totalBeats * 60) / bpm;
}
