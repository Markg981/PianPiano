import type { HandSelection } from '../music/model';
import type { MeasureLoop } from '../music/timeline';
import type { DynamicsReport } from './dynamics';
import type { TouchReport } from './touch';

/** Orologio in millisecondi. In produzione è `performance.now()`, nei test è simulato. */
export interface Clock {
  now(): number;
}

export const systemClock: Clock = { now: () => performance.now() };

export class ManualClock implements Clock {
  private t: number;
  constructor(start = 0) {
    this.t = start;
  }
  now(): number {
    return this.t;
  }
  advance(ms: number): void {
    this.t += ms;
  }
  set(ms: number): void {
    this.t = ms;
  }
}

export type PracticeMode = 'wait' | 'timed';
/** Guida mostrata: è solo una scelta di visualizzazione, non tocca il motore. */
export type GuideView = 'keys' | 'score' | 'both';

/** Conteggi per battuta. Altezza e ritmo restano separati. */
export interface MeasureStats {
  measureIndex: number;
  measureNumber: number;
  /** Note attese. */
  expected: number;
  /** Note attese suonate (in "A tempo": entro la finestra di abbinamento). */
  hit: number;
  /** Solo "A tempo": attacchi entro la tolleranza, in anticipo, in ritardo. */
  onTime: number;
  early: number;
  late: number;
  /** Solo "A tempo": note attese non suonate. */
  missed: number;
  /** Solo "A tempo": note suonate che non corrispondono a nessuna nota attesa. */
  extra: number;
  /** Solo "Aspetta che suoni": tasti sbagliati premuti mentre si aspettava questa battuta. */
  wrong: number;
}

export function emptyStats(measureIndex: number, measureNumber: number): MeasureStats {
  return { measureIndex, measureNumber, expected: 0, hit: 0, onTime: 0, early: 0, late: 0, missed: 0, extra: 0, wrong: 0 };
}

export interface RetryPassage {
  startMeasure: number;
  endMeasure: number;
  fromNumber: number;
  toNumber: number;
  score: number;
  kind: 'pitch' | 'rhythm' | 'mixed';
  suggestedBpm: number;
  text: string;
}

/** Risultato di un tentativo, così come viene salvato. */
export interface AttemptResult {
  mode: PracticeMode;
  hands: HandSelection;
  bpm: number;
  loop: MeasureLoop | null;
  /**
   * true se il brano (o l'intervallo scelto) è stato percorso per intero, dalla prima all'ultima
   * nota, almeno una volta. Arrivare alla fine partendo da una battuta successiva non basta.
   */
  completed: boolean;
  /**
   * Numero della battuta da cui è partito il tentativo, presente solo quando le note precedenti
   * dell'intervallo sono state saltate ("Parti dalla battuta…").
   */
  startMeasureNumber?: number;
  durationMs: number;
  expectedNotes: number;
  correctNotes: number;
  /** "Aspetta che suoni": tasti sbagliati. "A tempo": note in più. */
  wrongNotes: number;
  missed: number;
  onTime: number;
  early: number;
  late: number;
  passes: number;
  perMeasure: MeasureStats[];
  passages: RetryPassage[];
  view: GuideView;
  /** true se almeno una nota è arrivata dalla tastiera virtuale (modalità demo). */
  demo: boolean;
  /** Aiuti visibili durante il tentativo: 0 = tutti, 3 = nessuno. */
  aid?: 0 | 1 | 2 | 3;
  transposedBy: number;
  /**
   * Legato e staccato, dove lo spartito li chiede: presente solo se tutte le note sono arrivate
   * da una tastiera collegata via cavo e i passaggi misurati sono abbastanza.
   */
  touch?: TouchReport;
  /**
   * Dinamica, dove lo spartito la scrive: presente solo se tutte le note sono arrivate, con la
   * loro forza, da una tastiera collegata via cavo e c'è almeno un cambio da confrontare.
   */
  dynamics?: DynamicsReport;
}
