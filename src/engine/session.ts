import { PRACTICE_CONFIG } from '../config';
import { EPS, type HandSelection, type PracticeStep, type Score } from '../music/model';
import {
  buildSteps,
  loopBeats,
  measureAt,
  normalizeLoop,
  stepBounds,
  stepIndexAtOrAfter,
  stepIndexAtOrBefore,
  type MeasureLoop,
} from '../music/timeline';
import type { NoteSource } from '../midi/input';
import { DynamicsMeter, dynamicsPlan, type DynamicsPlan } from './dynamics';
import { pickRetryPassages } from './passages';
import { TimedEngine } from './timed';
import { TouchMeter, touchPlan, type TouchPlan } from './touch';
import type { AttemptResult, Clock, GuideView, PracticeMode } from './types';
import { WaitEngine } from './wait';

/**
 * Sessione di pratica: tiene insieme brano, mani, intervallo, tempo, modalità e posizione.
 *
 * La guida scelta (tasti, spartito, entrambi) è un semplice campo di visualizzazione:
 * `setView` non tocca posizione, intervallo in loop né tempo. Tastiera e spartito leggono
 * lo stesso `snapshot.step`, quindi evidenziano per costruzione lo stesso evento.
 */

export type SessionStatus = 'ready' | 'countin' | 'running' | 'paused' | 'finished';
export type PauseReason = 'user' | 'disconnected';

export interface SessionFeedback {
  kind: 'ok' | 'wrong' | 'early' | 'late' | 'miss' | 'extra';
  midi?: number;
  /** Contatore crescente: permette all'interfaccia di distinguere due riscontri uguali. */
  seq: number;
}

export interface SessionSnapshot {
  mode: PracticeMode;
  view: GuideView;
  hands: HandSelection;
  bpm: number;
  loop: MeasureLoop | null;
  status: SessionStatus;
  pauseReason: PauseReason | null;
  stepIndex: number;
  /** Evento corrente: unica fonte per tasti illuminati e cursore sullo spartito. */
  step: PracticeStep | null;
  nextStep: PracticeStep | null;
  positionBeat: number;
  measureIndex: number;
  measureNumber: number;
  /** Note dell'accordo corrente già suonate ("Aspetta che suoni"). */
  registered: number[];
  feedback: SessionFeedback | null;
  /** Battiti di conteggio iniziale rimasti. */
  countIn: number;
  passes: number;
  wrongNotes: number;
}

export interface SessionOptions {
  clock: Clock;
  bpm?: number;
  hands?: HandSelection;
  mode?: PracticeMode;
  view?: GuideView;
  loop?: MeasureLoop | null;
  chordWindowMs?: number;
  onTimeToleranceMs?: number;
  matchWindowMs?: number;
  countInBeats?: number | null;
  /** Esercizi di solo ritmo: in "A tempo" vale qualunque tasto. */
  anyPitch?: boolean;
  /** Ritardo d'arrivo delle note (vedi `TimedOptions.inputLagMs`); si cambia con `setInputLag`. */
  inputLagMs?: number;
}

/** Ciò che la sessione si aspetta di sentire adesso: lo usa l'ascolto dal microfono. */
export interface ExpectedNotes {
  midis: number[];
  /** Note da suonare insieme, gruppo per gruppo (in «A tempo» si aspettano più momenti vicini). */
  chords: number[][];
  /** Solo ritmo: va bene qualunque tasto. */
  any: boolean;
}

type Listener = () => void;

export class PracticeSession {
  readonly score: Score;
  private readonly clock: Clock;
  private readonly opts: SessionOptions;
  private listeners = new Set<Listener>();

  private mode: PracticeMode;
  private view: GuideView;
  private hands: HandSelection;
  private bpm: number;
  private loop: MeasureLoop | null;

  private steps: PracticeStep[] = [];
  private status: SessionStatus = 'ready';
  private pauseReason: PauseReason | null = null;
  private positionBeat = 0;
  private stepIndex = -1;
  private feedback: SessionFeedback | null = null;
  private feedbackSeq = 0;
  private countIn = 0;

  private wait: WaitEngine | null = null;
  private timed: TimedEngine | null = null;
  private startedAt: number | null = null;
  private activeMs = 0;
  private usedDemo = false;
  /** Legato e staccato: che cosa chiede lo spartito e come sono stati suonati (vedi `touch.ts`). */
  private touchPlan: TouchPlan = { staccato: new Map(), links: [] };
  private readonly touch = new TouchMeter();
  private dynamicsPlan: DynamicsPlan = { regions: [], hairpins: [] };
  private readonly dynamics = new DynamicsMeter();
  private inputLagMs: number;
  /** Ritardo misurato con la taratura: si toglie dall'orario di ogni nota in «A tempo». */
  private latencyMs = 0;
  /** Punto (in battiti) da cui è partito il primo giro del tentativo in corso. */
  private firstPassStartBeat = 0;
  private snapshot!: SessionSnapshot;

  constructor(score: Score, options: SessionOptions) {
    this.score = score;
    this.clock = options.clock;
    this.opts = options;
    this.mode = options.mode ?? 'wait';
    this.view = options.view ?? 'both';
    this.hands = options.hands ?? 'both';
    this.bpm = clampBpm(options.bpm ?? score.tempoBpm);
    this.inputLagMs = Math.max(0, options.inputLagMs ?? 0);
    this.loop = normalizeLoop(score, options.loop ?? null);
    this.positionBeat = this.rangeBeats().start;
    this.rebuild();
  }

  // ---- lettura -----------------------------------------------------------

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): SessionSnapshot => this.snapshot;

  getSteps(): PracticeStep[] {
    return this.steps;
  }

  /** Posizione continua in battiti (per animazioni e metronomo). */
  livePositionBeat(): number {
    if (this.timed && (this.status === 'running' || this.status === 'countin')) {
      return this.timed.positionBeat(this.clock.now());
    }
    return this.positionBeat;
  }

  /** Istante (ms dell'orologio) in cui cade un battito, se l'esecuzione a tempo è in corso. */
  timeOfBeat(beat: number): number | null {
    if (!this.timed || (this.status !== 'running' && this.status !== 'countin')) return null;
    return this.timed.timeOfBeat(beat);
  }

  rangeBeats(): { start: number; end: number } {
    return loopBeats(this.score, this.loop);
  }

  /**
   * Note attese in questo momento, oppure null se non si sta aspettando nulla di preciso.
   * In «Aspetta che suoni» è l'accordo corrente; in «A tempo» sono le note dei momenti vicini,
   * perché chi suona può essere un po' in anticipo o in ritardo.
   */
  expectedNotes(): ExpectedNotes | null {
    if (this.mode === 'wait') {
      const step = this.wait?.current;
      if (!step || (this.status !== 'ready' && this.status !== 'running')) return null;
      return { midis: [...step.midis], chords: [[...step.midis]], any: false };
    }
    if (!this.timed || (this.status !== 'running' && this.status !== 'countin')) return null;
    if (this.opts.anyPitch) return { midis: [], chords: [], any: true };
    const window = (this.opts.matchWindowMs ?? PRACTICE_CONFIG.matchWindowMs) + 140;
    const chords = this.timed.pendingAround(this.clock.now(), window + this.waitForNotesMs, window);
    return chords.length > 0 ? { midis: [...new Set(chords.flat())], chords, any: false } : null;
  }

  private get waitForNotesMs(): number {
    return this.inputLagMs + Math.max(0, this.latencyMs);
  }

  /** Taratura del ritardo (vedi `engine/latency`): positivo se le note arrivano tardi. */
  setLatency(ms: number): void {
    this.latencyMs = ms;
    if (this.timed) this.timed.inputLagMs = this.waitForNotesMs;
  }

  /** Le note arrivano in ritardo di circa `ms` (microfono) oppure subito (0: cavo, tasti a schermo). */
  setInputLag(ms: number): void {
    this.inputLagMs = Math.max(0, ms);
    if (this.timed) this.timed.inputLagMs = this.waitForNotesMs;
  }

  // ---- impostazioni ------------------------------------------------------

  /** Cambia solo la guida mostrata. Posizione, loop e tempo restano identici. */
  setView(view: GuideView): void {
    if (view === this.view) return;
    this.view = view;
    this.emit();
  }

  setHands(hands: HandSelection): void {
    if (hands === this.hands) return;
    this.suspendTimed();
    this.hands = hands;
    this.rebuild();
  }

  setLoop(loop: MeasureLoop | null): void {
    const normalized = normalizeLoop(this.score, loop);
    this.suspendTimed();
    this.loop = normalized;
    const range = this.rangeBeats();
    if (this.positionBeat < range.start - EPS || this.positionBeat >= range.end - EPS) {
      this.positionBeat = range.start;
    }
    this.rebuild();
  }

  setBpm(bpm: number): void {
    const next = clampBpm(bpm);
    if (next === this.bpm) return;
    this.suspendTimed();
    this.bpm = next;
    if (this.mode === 'timed') this.rebuild();
    else this.emit();
  }

  setMode(mode: PracticeMode): void {
    if (mode === this.mode) return;
    this.suspendTimed();
    this.mode = mode;
    this.rebuild();
  }

  /** Sposta la posizione all'inizio di una battuta (indice 0-based). */
  seekMeasure(measureIndex: number): void {
    const range = this.rangeBeats();
    const m = this.score.measures[Math.max(0, Math.min(this.score.measures.length - 1, measureIndex))];
    this.suspendTimed();
    this.positionBeat = Math.max(range.start, Math.min(m.start, range.end));
    if (this.positionBeat >= range.end - EPS) this.positionBeat = range.start;
    this.rebuild();
  }

  // ---- trasporto ---------------------------------------------------------

  start(): void {
    if (this.status === 'running' || this.status === 'countin') return;
    if (this.status === 'paused') {
      this.resume();
      return;
    }
    if (this.status === 'finished') {
      this.positionBeat = this.rangeBeats().start;
      this.rebuild();
    }
    const now = this.clock.now();
    this.startedAt = now;
    this.pauseReason = null;
    if (this.mode === 'wait') {
      this.status = 'running';
    } else {
      const range = this.rangeBeats();
      const startBeat = Math.max(range.start, measureAt(this.score, this.positionBeat).start);
      this.positionBeat = startBeat;
      this.firstPassStartBeat = startBeat;
      this.timed = new TimedEngine(this.steps, {
        bpm: this.bpm,
        countInBeats: this.countInBeats(),
        startBeat,
        rangeStart: range.start,
        rangeEnd: range.end,
        loop: this.loop !== null,
        onTimeToleranceMs: this.opts.onTimeToleranceMs ?? PRACTICE_CONFIG.onTimeToleranceMs,
        matchWindowMs: this.opts.matchWindowMs ?? PRACTICE_CONFIG.matchWindowMs,
        anyPitch: this.opts.anyPitch,
        inputLagMs: this.waitForNotesMs,
      });
      this.timed.start(now);
      this.status = 'countin';
      this.countIn = this.timed.countInRemaining(now);
      if (this.countIn === 0) this.status = 'running';
    }
    this.syncStep();
    this.emit();
  }

  pause(reason: PauseReason = 'user'): void {
    if (this.status !== 'running' && this.status !== 'countin') return;
    const now = this.clock.now();
    if (this.timed) {
      this.timed.pause(now);
      this.positionBeat = this.timed.positionBeat(now);
    }
    this.closeActiveSpan(now);
    this.status = 'paused';
    this.pauseReason = reason;
    this.countIn = 0;
    this.syncStep();
    this.emit();
  }

  resume(): void {
    if (this.status !== 'paused') return;
    const now = this.clock.now();
    this.startedAt = now;
    this.pauseReason = null;
    if (this.mode === 'wait') {
      this.status = 'running';
    } else if (this.timed) {
      const range = this.rangeBeats();
      const from = Math.max(range.start, measureAt(this.score, this.positionBeat).start);
      this.positionBeat = from;
      this.timed.resume(now, from);
      this.status = 'countin';
      this.countIn = this.timed.countInRemaining(now);
      if (this.countIn === 0) this.status = 'running';
    } else {
      this.status = 'ready';
      this.start();
      return;
    }
    this.syncStep();
    this.emit();
  }

  /** Conclude il tentativo in corso (per esempio per uscire da un loop). */
  finish(): void {
    if (this.status === 'ready' || this.status === 'finished') return;
    const now = this.clock.now();
    if (this.timed) {
      if (this.status !== 'paused') this.positionBeat = this.timed.positionBeat(now);
      this.timed.stop(now);
    }
    this.closeActiveSpan(now);
    this.status = 'finished';
    this.pauseReason = null;
    this.countIn = 0;
    this.emit();
  }

  /** Ricomincia dall'inizio dell'intervallo azzerando i conteggi. */
  restart(): void {
    this.suspendTimed();
    this.positionBeat = this.rangeBeats().start;
    this.rebuild();
  }

  /** La tastiera si è scollegata (o il microfono si è spento): pausa, posizione conservata. */
  handleDisconnect(): void {
    this.pause('disconnected');
  }

  // ---- ingresso note -----------------------------------------------------

  handleNoteOn(midi: number, timeMs: number = this.clock.now(), source: NoteSource = 'midi', velocity?: number): void {
    if (this.mode === 'wait') {
      if (this.status === 'ready') this.start();
      if (this.status !== 'running' || !this.wait) return;
      if (source === 'demo') this.usedDemo = true;
      const expected = this.wait.current;
      const events = this.wait.noteOn(midi, timeMs);
      for (const ev of events) {
        if (ev.type === 'wrong') this.setFeedback('wrong', midi);
        else if (ev.type === 'progress' || ev.type === 'advance') {
          this.setFeedback('ok', midi);
          if (expected) this.noteTouch(expected.onset, midi, timeMs, source, velocity);
        } else if (ev.type === 'finished') {
          this.closeActiveSpan(this.clock.now());
          this.status = 'finished';
        }
      }
      this.syncStep();
      this.emit();
      return;
    }
    if (!this.timed || (this.status !== 'running' && this.status !== 'countin')) return;
    const events = this.timed.noteOn(midi, timeMs - this.latencyMs);
    if (events.length === 0) return;
    if (source === 'demo') this.usedDemo = true;
    for (const ev of events) {
      if (ev.type === 'hit') {
        this.setFeedback(ev.target.timing === 'on-time' ? 'ok' : ev.target.timing === 'early' ? 'early' : 'late', midi);
        this.noteTouch(ev.target.beat, ev.target.midi, timeMs, source, velocity);
      } else if (ev.type === 'extra') {
        this.setFeedback('extra', midi);
      }
    }
    this.emit();
  }

  /** Un tasto è stato lasciato: serve solo a misurare legato e staccato, e solo dalla tastiera via cavo. */
  handleNoteOff(midi: number, timeMs: number = this.clock.now(), source: NoteSource = 'midi'): void {
    if (source === 'midi') this.touch.release(midi, timeMs);
  }

  private noteTouch(onset: number, midi: number, timeMs: number, source: NoteSource, velocity?: number): void {
    if (source === 'midi') this.touch.hit(onset, midi, timeMs);
    else this.touch.spoil();
    if (source === 'midi' && velocity !== undefined) this.dynamics.hit(onset, velocity);
    else this.dynamics.spoil();
  }

  /** Lo spartito ha segni di dinamica da confrontare. */
  asksDynamics(): boolean {
    return this.dynamicsPlan.regions.length > 1 || this.dynamicsPlan.hairpins.length > 0;
  }

  /** Lo spartito, per le mani scelte, chiede legato o staccato da qualche parte. */
  asksTouch(): boolean {
    return this.touchPlan.links.length > 0 || this.touchPlan.staccato.size > 0;
  }

  /** Da chiamare a ogni fotogramma in "A tempo". Notifica solo se qualcosa è cambiato. */
  tick(): void {
    if (!this.timed || (this.status !== 'running' && this.status !== 'countin')) return;
    const now = this.clock.now();
    const events = this.timed.tick(now);
    let changed = false;
    for (const ev of events) {
      if (ev.type === 'miss') {
        this.setFeedback('miss', ev.target.midi);
        changed = true;
      } else if (ev.type === 'loop') {
        changed = true;
      } else if (ev.type === 'finished') {
        this.closeActiveSpan(now);
        this.status = 'finished';
        changed = true;
      }
    }
    const countIn = this.timed.countInRemaining(now);
    if (countIn !== this.countIn) {
      this.countIn = countIn;
      changed = true;
    }
    if (this.status === 'countin' && countIn === 0) {
      this.status = 'running';
      changed = true;
    }
    this.positionBeat = this.timed.positionBeat(now);
    const before = this.stepIndex;
    this.syncStep();
    if (changed || before !== this.stepIndex) this.emit();
  }

  // ---- risultato ---------------------------------------------------------

  /** Risultato del tentativo in corso o appena concluso; null se non si è suonato nulla. */
  result(): AttemptResult | null {
    const durationMs = this.activeMs + (this.startedAt !== null ? this.clock.now() - this.startedAt : 0);
    const touch = this.touch.report(this.touchPlan, this.bpm, this.clock.now());
    const dynamics = this.dynamics.report(this.dynamicsPlan);
    const base = {
      ...(touch ? { touch } : {}),
      ...(dynamics ? { dynamics } : {}),
      mode: this.mode,
      hands: this.hands,
      bpm: this.bpm,
      loop: this.loop,
      durationMs,
      view: this.view,
      demo: this.usedDemo,
      transposedBy: this.score.transposedBy,
    };
    if (this.mode === 'wait') {
      if (!this.wait) return null;
      const w = this.wait;
      if (w.correctNotes === 0 && w.wrongNotes === 0) return null;
      const perMeasure = w.perMeasure();
      return {
        ...base,
        ...this.coverage(w.passes),
        expectedNotes: w.expectedNotes(),
        correctNotes: w.correctNotes,
        wrongNotes: w.wrongNotes,
        missed: 0,
        onTime: 0,
        early: 0,
        late: 0,
        passes: w.passes,
        perMeasure,
        passages: pickRetryPassages(perMeasure, this.bpm),
      };
    }
    if (!this.timed) return null;
    const r = this.timed.result();
    if (r.expected === 0 && r.extra === 0) return null;
    return {
      ...base,
      ...this.coverage(r.passes),
      expectedNotes: r.expected,
      correctNotes: r.hit,
      wrongNotes: r.extra,
      missed: r.missed,
      onTime: r.onTime,
      early: r.early,
      late: r.late,
      passes: r.passes,
      perMeasure: r.perMeasure,
      passages: pickRetryPassages(r.perMeasure, this.bpm),
    };
  }

  // ---- interni -----------------------------------------------------------

  private countInBeats(): number {
    const configured = this.opts.countInBeats === undefined ? PRACTICE_CONFIG.countInBeats : this.opts.countInBeats;
    if (configured !== null && configured !== undefined) return configured;
    const ts = this.score.measures[0]?.timeSig ?? { beats: 4, beatType: 4 };
    return (ts.beats * 4) / ts.beatType;
  }

  /** Se l'esecuzione a tempo è in corso la sospende conservando la posizione. */
  private suspendTimed(): void {
    if (this.timed && (this.status === 'running' || this.status === 'countin')) {
      const now = this.clock.now();
      this.positionBeat = this.timed.positionBeat(now);
      this.timed.stop(now);
    }
  }

  /** Ricostruisce passi e motore mantenendo la posizione musicale; azzera i conteggi. */
  private rebuild(): void {
    this.steps = buildSteps(this.score, this.hands);
    this.touchPlan = touchPlan(this.score, this.hands);
    this.touch.reset();
    this.dynamicsPlan = dynamicsPlan(this.score);
    this.dynamics.reset();
    const range = this.rangeBeats();
    this.positionBeat = Math.max(range.start, Math.min(this.positionBeat, range.end));
    this.timed = null;
    this.wait = null;
    this.startedAt = null;
    this.activeMs = 0;
    this.usedDemo = false;
    this.feedback = null;
    this.countIn = 0;
    this.pauseReason = null;
    this.status = 'ready';
    if (this.mode === 'wait') {
      const bounds = stepBounds(this.steps, range);
      this.wait = new WaitEngine(this.steps, {
        chordWindowMs: this.opts.chordWindowMs ?? PRACTICE_CONFIG.chordWindowMs,
        range: bounds ?? { first: 0, last: -1 },
        loop: this.loop !== null,
      });
      if (bounds) {
        const at = stepIndexAtOrAfter(this.steps, this.positionBeat);
        this.wait.seek(Math.min(at, bounds.last));
      }
    }
    this.syncStep();
    this.firstPassStartBeat = this.positionBeat;
    this.emit();
  }

  /**
   * Un tentativo vale come "percorso per intero" solo se almeno un giro ha coperto tutte le note
   * dell'intervallo: il primo giro non conta quando è partito da una battuta successiva.
   */
  private coverage(passes: number): { completed: boolean; startMeasureNumber?: number } {
    const range = this.rangeBeats();
    const startedLater = this.steps.some(
      (s) => !s.isRest && s.onset >= range.start - EPS && s.onset < this.firstPassStartBeat - EPS,
    );
    if (!startedLater) return { completed: passes >= 1 };
    return {
      completed: passes >= 2,
      startMeasureNumber: measureAt(this.score, this.firstPassStartBeat).number,
    };
  }

  private syncStep(): void {
    if (this.mode === 'wait' && this.wait) {
      const current = this.wait.current;
      if (current) {
        this.stepIndex = current.index;
        this.positionBeat = current.onset;
      } else {
        this.stepIndex = -1;
        this.positionBeat = this.rangeBeats().end;
      }
      return;
    }
    const range = this.rangeBeats();
    const bounds = stepBounds(this.steps, range);
    if (!bounds) {
      this.stepIndex = -1;
      return;
    }
    const beat = Math.max(range.start, this.positionBeat);
    let idx = stepIndexAtOrBefore(this.steps, beat);
    if (idx < bounds.first) idx = bounds.first;
    if (idx > bounds.last) idx = bounds.last;
    this.stepIndex = idx;
  }

  private setFeedback(kind: SessionFeedback['kind'], midi?: number): void {
    this.feedback = { kind, midi, seq: ++this.feedbackSeq };
  }

  private closeActiveSpan(now: number): void {
    if (this.startedAt !== null) {
      this.activeMs += now - this.startedAt;
      this.startedAt = null;
    }
  }

  private emit(): void {
    const step = this.stepIndex >= 0 ? (this.steps[this.stepIndex] ?? null) : null;
    const range = this.rangeBeats();
    const bounds = stepBounds(this.steps, range);
    let nextStep: PracticeStep | null = null;
    if (step && bounds) {
      for (let i = step.index + 1; i <= bounds.last; i++) {
        if (!this.steps[i].isRest) {
          nextStep = this.steps[i];
          break;
        }
      }
    }
    const measure = measureAt(this.score, Math.min(this.positionBeat, Math.max(0, this.score.totalBeats - EPS)));
    this.snapshot = {
      mode: this.mode,
      view: this.view,
      hands: this.hands,
      bpm: this.bpm,
      loop: this.loop,
      status: this.status,
      pauseReason: this.pauseReason,
      stepIndex: this.stepIndex,
      step,
      nextStep,
      positionBeat: this.positionBeat,
      measureIndex: step ? step.measureIndex : measure.index,
      measureNumber: step ? step.measureNumber : measure.number,
      registered: this.wait ? this.wait.registered() : [],
      feedback: this.feedback,
      countIn: this.countIn,
      passes: this.wait ? this.wait.passes : (this.timed?.passes ?? 0),
      wrongNotes: this.wait ? this.wait.wrongNotes : 0,
    };
    for (const l of this.listeners) l();
  }
}

export function clampBpm(bpm: number): number {
  return Math.max(PRACTICE_CONFIG.minBpm, Math.min(PRACTICE_CONFIG.maxBpm, Math.round(bpm)));
}
