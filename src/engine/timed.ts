import { EPS, type PracticeStep } from '../music/model';
import { emptyStats, type MeasureStats } from './types';

/**
 * Modalità "A tempo".
 *
 * Il cursore segue una linea temporale musicale e prosegue anche in presenza di errori.
 * Altezza e ritmo sono contati separatamente:
 *  - nota giusta: una nota attesa suonata entro `matchWindowMs` dal suo momento;
 *  - puntuale / in anticipo / in ritardo: confronto con `onTimeToleranceMs`;
 *  - omissione: nota attesa mai suonata entro la finestra;
 *  - nota in più: nota suonata che non corrisponde a nessuna nota attesa.
 * Dinamica, legato e pedale NON sono valutati.
 */

export interface TimedOptions {
  bpm: number;
  countInBeats: number;
  /** Battito da cui parte l'esecuzione (dentro l'intervallo). */
  startBeat: number;
  /** Intervallo praticato, in battiti; `rangeEnd` è escluso. */
  rangeStart: number;
  rangeEnd: number;
  loop: boolean;
  onTimeToleranceMs: number;
  matchWindowMs: number;
  /** Esercizi di solo ritmo: qualunque tasto vale per la nota attesa. */
  anyPitch?: boolean;
  /**
   * Ritardo con cui le note possono arrivare rispetto a quando sono state suonate (dal microfono
   * servono alcuni decimi di secondo per riconoscerle). Una nota attesa viene data per mancata
   * solo dopo questo tempo in più: l'istante di ogni nota resta quello vero dell'attacco.
   */
  inputLagMs?: number;
}

export interface TimedTarget {
  id: number;
  stepIndex: number;
  midi: number;
  measureIndex: number;
  measureNumber: number;
  beat: number;
  timeMs: number;
  status: 'pending' | 'hit' | 'missed' | 'dropped';
  deltaMs?: number;
  timing?: 'on-time' | 'early' | 'late';
}

export type TimedEvent =
  | { type: 'hit'; target: TimedTarget }
  | { type: 'miss'; target: TimedTarget }
  | { type: 'extra'; midi: number; measureIndex: number }
  | { type: 'loop'; pass: number }
  | { type: 'finished' };

export interface TimedResult {
  bpm: number;
  expected: number;
  hit: number;
  onTime: number;
  early: number;
  late: number;
  missed: number;
  extra: number;
  /** Scarto medio in valore assoluto degli attacchi abbinati, in millisecondi. */
  meanAbsDeltaMs: number | null;
  passes: number;
  perMeasure: MeasureStats[];
}

export type TimedState = 'idle' | 'running' | 'paused' | 'finished';

export class TimedEngine {
  state: TimedState = 'idle';
  passes = 0;
  readonly targets: TimedTarget[] = [];
  /** Vedi `TimedOptions.inputLagMs`: si può cambiare anche durante l'esecuzione. */
  inputLagMs: number;

  private readonly beatMs: number;
  private segStartBeat = 0;
  private segT0 = 0;
  private segEndMs = 0;
  private ignoreBefore = -Infinity;
  private extras: Array<{ midi: number; measureIndex: number; measureNumber: number }> = [];
  private nextId = 0;
  private pausedBeat: number;

  constructor(
    private readonly steps: PracticeStep[],
    private readonly opts: TimedOptions,
  ) {
    this.beatMs = 60000 / opts.bpm;
    this.pausedBeat = opts.startBeat;
    this.inputLagMs = Math.max(0, opts.inputLagMs ?? 0);
  }

  start(nowMs: number): void {
    this.state = 'running';
    this.beginSegment(this.opts.startBeat, nowMs + this.opts.countInBeats * this.beatMs);
    this.ignoreBefore = this.segT0 - this.opts.matchWindowMs;
  }

  /** Posizione musicale in battiti (durante il conteggio iniziale è prima dell'inizio). */
  positionBeat(nowMs: number): number {
    if (this.state === 'idle') return this.opts.startBeat;
    if (this.state === 'paused') return this.pausedBeat;
    return Math.min(this.opts.rangeEnd, this.segStartBeat + (nowMs - this.segT0) / this.beatMs);
  }

  /** Battiti di conteggio iniziale ancora da sentire (0 = si suona). */
  countInRemaining(nowMs: number): number {
    if (this.state !== 'running' || nowMs >= this.segT0) return 0;
    return Math.ceil((this.segT0 - nowMs) / this.beatMs - 1e-9);
  }

  /** Istante (ms) in cui cade un battito del segmento corrente: serve al metronomo. */
  timeOfBeat(beat: number): number {
    return this.segT0 + (beat - this.segStartBeat) * this.beatMs;
  }

  noteOn(midi: number, nowMs: number): TimedEvent[] {
    if (this.state !== 'running') return [];
    if (nowMs < this.ignoreBefore) return []; // prove durante il conteggio: non contano

    let best: TimedTarget | null = null;
    let bestAbs = Infinity;
    for (const t of this.targets) {
      if (t.status !== 'pending') continue;
      if (!this.opts.anyPitch && t.midi !== midi) continue;
      const abs = Math.abs(nowMs - t.timeMs);
      if (abs <= this.opts.matchWindowMs && abs < bestAbs) {
        best = t;
        bestAbs = abs;
      }
    }
    if (best) {
      best.status = 'hit';
      best.deltaMs = nowMs - best.timeMs;
      best.timing =
        Math.abs(best.deltaMs) <= this.opts.onTimeToleranceMs ? 'on-time' : best.deltaMs < 0 ? 'early' : 'late';
      return [{ type: 'hit', target: best }];
    }
    const at = this.measureAtTime(nowMs);
    this.extras.push({ midi, ...at });
    return [{ type: 'extra', midi, measureIndex: at.measureIndex }];
  }

  /** Avanza il tempo: segna le omissioni, gestisce fine e ripetizione dell'intervallo. */
  tick(nowMs: number): TimedEvent[] {
    if (this.state !== 'running') return [];
    const events: TimedEvent[] = [];
    for (;;) {
      this.markMisses(nowMs - this.inputLagMs, events);
      if (nowMs >= this.segEndMs && this.opts.loop) {
        this.passes++;
        this.beginSegment(this.opts.rangeStart, this.segEndMs, true);
        events.push({ type: 'loop', pass: this.passes });
        continue;
      }
      break;
    }
    if (!this.opts.loop && nowMs >= this.segEndMs && !this.targets.some((t) => t.status === 'pending')) {
      this.passes++;
      this.state = 'finished';
      events.push({ type: 'finished' });
    }
    return events;
  }

  /**
   * Note attese intorno a `nowMs`, raggruppate per momento (un gruppo = un accordo): serve a dire
   * al microfono che cosa aspettarsi. Un accordo resta intero finché gli manca anche una sola
   * nota: quelle già riconosciute aiutano a riconoscere le altre.
   */
  pendingAround(nowMs: number, beforeMs: number, afterMs: number): number[][] {
    const groups = new Map<number, { midis: number[]; open: boolean }>();
    for (const t of this.targets) {
      if ((t.status !== 'pending' && t.status !== 'hit') || t.timeMs < nowMs - beforeMs || t.timeMs > nowMs + afterMs) continue;
      let group = groups.get(t.timeMs);
      if (!group) groups.set(t.timeMs, (group = { midis: [], open: false }));
      group.midis.push(t.midi);
      if (t.status === 'pending') group.open = true;
    }
    return [...groups.entries()]
      .filter((g) => g[1].open)
      .sort((a, b) => a[0] - b[0])
      .map((g) => g[1].midis);
  }

  /** Mette in pausa conservando la posizione; le note non ancora dovute non contano. */
  pause(nowMs: number): void {
    if (this.state !== 'running') return;
    this.markMisses(nowMs - this.inputLagMs, []);
    this.pausedBeat = Math.max(this.opts.rangeStart, this.positionBeat(nowMs));
    for (const t of this.targets) if (t.status === 'pending') t.status = 'dropped';
    this.state = 'paused';
  }

  /** Riprende da `fromBeat` con un nuovo conteggio iniziale. */
  resume(nowMs: number, fromBeat: number): void {
    if (this.state !== 'paused') return;
    this.state = 'running';
    this.beginSegment(fromBeat, nowMs + this.opts.countInBeats * this.beatMs);
    this.ignoreBefore = this.segT0 - this.opts.matchWindowMs;
  }

  /** Interrompe l'esecuzione: ciò che non era ancora dovuto non viene giudicato. */
  stop(nowMs: number): void {
    if (this.state === 'running') this.pause(nowMs);
    this.state = 'finished';
  }

  result(): TimedResult {
    const stats = new Map<number, MeasureStats>();
    const stat = (measureIndex: number, measureNumber: number) => {
      let s = stats.get(measureIndex);
      if (!s) {
        s = emptyStats(measureIndex, measureNumber);
        stats.set(measureIndex, s);
      }
      return s;
    };
    let hit = 0;
    let onTime = 0;
    let early = 0;
    let late = 0;
    let missed = 0;
    let sumAbs = 0;
    for (const t of this.targets) {
      if (t.status !== 'hit' && t.status !== 'missed') continue;
      const s = stat(t.measureIndex, t.measureNumber);
      s.expected++;
      if (t.status === 'missed') {
        s.missed++;
        missed++;
        continue;
      }
      s.hit++;
      hit++;
      sumAbs += Math.abs(t.deltaMs ?? 0);
      if (t.timing === 'on-time') {
        s.onTime++;
        onTime++;
      } else if (t.timing === 'early') {
        s.early++;
        early++;
      } else {
        s.late++;
        late++;
      }
    }
    for (const e of this.extras) stat(e.measureIndex, e.measureNumber).extra++;
    return {
      bpm: this.opts.bpm,
      expected: hit + missed,
      hit,
      onTime,
      early,
      late,
      missed,
      extra: this.extras.length,
      meanAbsDeltaMs: hit > 0 ? sumAbs / hit : null,
      passes: this.passes,
      perMeasure: [...stats.values()].sort((a, b) => a.measureIndex - b.measureIndex),
    };
  }

  /**
   * Apre un segmento della linea temporale. In loop le note del giro successivo vengono
   * messe in coda subito: chi anticipa di poco il primo attacco del nuovo giro deve vedersi
   * riconosciuta la nota, non una "nota in più" seguita da un'omissione.
   */
  private beginSegment(startBeat: number, t0: number, prequeued = false): void {
    this.segStartBeat = startBeat;
    this.segT0 = t0;
    this.segEndMs = t0 + (this.opts.rangeEnd - startBeat) * this.beatMs;
    if (!prequeued) this.addTargets(startBeat, t0);
    if (this.opts.loop) this.addTargets(this.opts.rangeStart, this.segEndMs);
  }

  private addTargets(startBeat: number, t0: number): void {
    for (const step of this.steps) {
      if (step.isRest) continue;
      if (step.onset < startBeat - EPS || step.onset >= this.opts.rangeEnd - EPS) continue;
      for (const midi of step.midis) {
        this.targets.push({
          id: this.nextId++,
          stepIndex: step.index,
          midi,
          measureIndex: step.measureIndex,
          measureNumber: step.measureNumber,
          beat: step.onset,
          timeMs: t0 + (step.onset - startBeat) * this.beatMs,
          status: 'pending',
        });
      }
    }
  }

  private markMisses(nowMs: number, events: TimedEvent[]): void {
    for (const t of this.targets) {
      if (t.status === 'pending' && nowMs > t.timeMs + this.opts.matchWindowMs) {
        t.status = 'missed';
        events.push({ type: 'miss', target: t });
      }
    }
  }

  private measureAtTime(nowMs: number): { measureIndex: number; measureNumber: number } {
    const beat = Math.max(this.opts.rangeStart, this.positionBeat(nowMs));
    let found: PracticeStep | undefined;
    for (const s of this.steps) {
      if (s.onset <= beat + EPS) found = s;
      else break;
    }
    const step = found ?? this.steps[0];
    return { measureIndex: step?.measureIndex ?? 0, measureNumber: step?.measureNumber ?? 1 };
  }
}
