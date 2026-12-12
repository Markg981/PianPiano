import type { PracticeStep } from '../music/model';
import { emptyStats, type MeasureStats } from './types';

/**
 * Modalità "Aspetta che suoni".
 *
 * Il motore guarda SOLO i nuovi attacchi (Note On): non conosce lo stato dei tasti tenuti.
 * Ne segue che una nota tenuta da un evento precedente non vale come nuovo attacco e che
 * i ribattuti richiedono un nuovo Note On. Le pause non richiedono input e vengono saltate.
 * Qui non esiste alcun giudizio sul ritmo.
 */

export interface StepRange {
  first: number;
  last: number;
}

export type WaitEvent =
  | { type: 'progress'; stepIndex: number; midi: number; registered: number[]; remaining: number[] }
  | { type: 'advance'; fromIndex: number; toIndex: number; restsSkipped: number }
  | { type: 'wrong'; stepIndex: number; midi: number; expected: number[] }
  | { type: 'loop'; pass: number }
  | { type: 'finished' };

export interface WaitOptions {
  /** Finestra entro cui devono arrivare le note di uno stesso accordo. */
  chordWindowMs: number;
  range?: StepRange | null;
  loop?: boolean;
}

export class WaitEngine {
  private readonly range: StepRange;
  private readonly pending = new Map<number, number>();
  private readonly stats = new Map<number, MeasureStats>();
  private readonly loop: boolean;
  private readonly chordWindowMs: number;
  /** Il giro in corso ha già ricevuto un attacco: le sue note attese sono state contate. */
  private passOpen = false;

  /** Indice del passo atteso (sempre un passo con note, mai una pausa). */
  index: number;
  finished = false;
  passes = 0;
  wrongNotes = 0;
  correctNotes = 0;
  stepsCompleted = 0;

  constructor(
    private readonly steps: PracticeStep[],
    options: WaitOptions,
  ) {
    this.range = options.range ?? { first: 0, last: steps.length - 1 };
    this.loop = options.loop ?? false;
    this.chordWindowMs = options.chordWindowMs;
    this.index = this.skipRests(this.range.first);
    if (this.index > this.range.last) this.finished = true;
  }

  get current(): PracticeStep | null {
    return this.finished ? null : (this.steps[this.index] ?? null);
  }

  /** Note dell'accordo corrente già suonate (entro la finestra). */
  registered(): number[] {
    return [...this.pending.keys()].sort((a, b) => a - b);
  }

  noteOn(midi: number, timeMs: number): WaitEvent[] {
    const step = this.current;
    if (!step) return [];

    if (!this.passOpen) {
      // Le note attese si contano da dove il giro comincia davvero: partendo da una battuta
      // successiva, quelle saltate non entrano nel risultato come se fossero state mancate.
      this.countExpected(this.index, 1);
      this.passOpen = true;
    }

    if (!step.midis.includes(midi)) {
      this.wrongNotes++;
      this.stat(step).wrong++;
      // Un tasto sbagliato annulla l'accordo in corso: va suonato pulito.
      this.pending.clear();
      return [{ type: 'wrong', stepIndex: step.index, midi, expected: [...step.midis] }];
    }

    for (const [m, t] of this.pending) {
      if (timeMs - t > this.chordWindowMs) this.pending.delete(m);
    }
    this.pending.set(midi, timeMs);

    const remaining = step.midis.filter((m) => !this.pending.has(m));
    if (remaining.length > 0) {
      return [{ type: 'progress', stepIndex: step.index, midi, registered: this.registered(), remaining }];
    }

    // Passo completato.
    this.pending.clear();
    this.correctNotes += step.midis.length;
    this.stepsCompleted++;
    this.stat(step).hit += step.midis.length;

    const fromIndex = this.index;
    const next = this.skipRests(fromIndex + 1);
    const restsSkipped = Math.min(next, this.range.last + 1) - (fromIndex + 1);
    if (next > this.range.last) {
      this.passes++;
      this.passOpen = false;
      if (this.loop) {
        this.index = this.skipRests(this.range.first);
        return [
          { type: 'advance', fromIndex, toIndex: this.index, restsSkipped },
          { type: 'loop', pass: this.passes },
        ];
      }
      this.index = this.range.last + 1;
      this.finished = true;
      return [{ type: 'advance', fromIndex, toIndex: this.index, restsSkipped }, { type: 'finished' }];
    }
    this.index = next;
    return [{ type: 'advance', fromIndex, toIndex: next, restsSkipped }];
  }

  /** Sposta l'attesa su un altro passo (per esempio dopo "parti dalla battuta…"). */
  seek(stepIndex: number): void {
    const clamped = Math.max(this.range.first, Math.min(this.range.last, stepIndex));
    if (this.passOpen) {
      // Le note del giro non ancora raggiunte non sono più richieste: si riconta dal nuovo punto.
      this.countExpected(this.index, -1);
      this.passOpen = false;
    }
    this.pending.clear();
    this.index = this.skipRests(clamped);
    this.finished = this.index > this.range.last;
  }

  perMeasure(): MeasureStats[] {
    return [...this.stats.values()].sort((a, b) => a.measureIndex - b.measureIndex);
  }

  expectedNotes(): number {
    return this.perMeasure().reduce((sum, s) => sum + s.expected, 0);
  }

  /** Aggiunge (o toglie) alle note attese quelle dei passi da `from` alla fine dell'intervallo. */
  private countExpected(from: number, sign: 1 | -1): void {
    for (let i = from; i <= this.range.last; i++) {
      const s = this.steps[i];
      if (s && !s.isRest) this.stat(s).expected += sign * s.midis.length;
    }
  }

  private skipRests(from: number): number {
    let i = from;
    while (i <= this.range.last && this.steps[i]?.isRest) i++;
    return i;
  }

  private stat(step: PracticeStep): MeasureStats {
    let s = this.stats.get(step.measureIndex);
    if (!s) {
      s = emptyStats(step.measureIndex, step.measureNumber);
      this.stats.set(step.measureIndex, s);
    }
    return s;
  }
}
