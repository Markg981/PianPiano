/**
 * Modello musicale normalizzato: unica fonte per spartito, tastiera guidata,
 * anteprima audio e valutazione. Le posizioni sono in battiti = semiminime.
 */

export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type Hand = 'R' | 'L';
export type HandSelection = 'R' | 'L' | 'both';
/** Come è stata stabilita la mano di una nota. */
export type HandSource = 'explicit' | 'staff' | 'clef' | 'user' | 'unknown';

export interface Pitch {
  step: Step;
  /** Alterazione in semitoni: -2..2. */
  alter: number;
  /** Ottava nella notazione scientifica usata da MusicXML (Do centrale = C4 = MIDI 60). */
  octave: number;
}

export type NoteType = 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd';

export interface ScoreNote {
  /** Identificatore stabile, es. "m3-s1-v1-n2". */
  id: string;
  /** Parte del file di origine (solo provenienza). */
  partIndex: number;
  /** Indice della battuta (0-based). */
  measureIndex: number;
  /** Pentagramma 1 (superiore) o 2 (inferiore) del sistema pianistico normalizzato. */
  staff: number;
  voice: number;
  /** Attacco in battiti dall'inizio del brano. */
  onset: number;
  /** Durata scritta in battiti. */
  duration: number;
  rest: boolean;
  /** Assente per le pause. */
  midi?: number;
  pitch?: Pitch;
  /** La nota è la continuazione di una legatura di valore: non richiede un nuovo attacco. */
  tieStop: boolean;
  /** Da questa nota parte una legatura di valore. */
  tieStart: boolean;
  /** Durata effettiva (somma della catena di legature) — valida per le note senza tieStop. */
  soundingDuration: number;
  type?: NoteType;
  dots: number;
  /** Diteggiatura 1–5 se presente nel file. Non viene mai valutata. */
  fingering?: number;
  /** Puntino di staccato scritto sulla nota: la nota dura meno del suo valore. */
  staccato?: boolean;
  /** Da questa nota parte un arco di legato (legatura di espressione). */
  slurStart?: boolean;
  /** Su questa nota arriva un arco di legato. */
  slurStop?: boolean;
  /** Gruppo irregolare (es. terzina: actual 3, normal 2). */
  tuplet?: { actual: number; normal: number };
}

export interface Measure {
  index: number;
  /** Numero mostrato all'utente (di solito index + 1, 0 per l'anacrusi). */
  number: number;
  /** Attacco in battiti. */
  start: number;
  /** Lunghezza effettiva in battiti. */
  length: number;
  timeSig: { beats: number; beatType: number };
  /**
   * Solo nei brani con ritornelli, che il modello tiene già svolti nell'ordine in cui si suonano:
   * posizione di questa battuta nello spartito scritto (0-based).
   */
  written?: number;
  /** Quale passaggio è, quando la battuta scritta si suona più di una volta (2 = seconda volta). */
  pass?: number;
}

/** Segni di forma di una battuta scritta: ritornelli, finali alternativi, «Fine» e «D.C. al Fine». */
export interface FormMark {
  /** Stanghetta di inizio ritornello all'inizio della battuta. */
  repeatStart?: boolean;
  /** Stanghetta di fine ritornello alla fine della battuta: quante volte si suona il tratto (di solito 2). */
  repeatEnd?: number;
  /** La battuta sta sotto un finale alternativo: a quali passaggi appartiene (es. [1] oppure [2]). */
  ending?: number[];
  /** Qui si apre la parentesi del finale. */
  endingOpen?: boolean;
  /** Qui si chiude: «stop» con la stanghetta scesa, «discontinue» lasciata aperta (ultimo finale). */
  endingClose?: 'stop' | 'discontinue';
  /** «Fine» alla fine della battuta: dopo il Da Capo si finisce qui. */
  fine?: boolean;
  /** «D.C.» alla fine della battuta: si riparte dall'inizio (senza rifare i ritornelli). */
  dacapo?: boolean;
}

export type DynamicLevel = 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff';
export const DYNAMIC_LEVELS: readonly DynamicLevel[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];

/** Dinamica scritta: i segni (p, f…) e le forcelle di crescendo e diminuendo. Posizioni in battiti. */
export interface ScoreDynamics {
  marks: Array<{ onset: number; level: DynamicLevel }>;
  hairpins: Array<{ start: number; end: number; kind: 'cresc' | 'dim' }>;
}

export interface StaffInfo {
  /** Parte del file di origine. */
  partIndex: number;
  staff: number;
  clef: 'treble' | 'bass';
  hand: Hand;
  handSource: HandSource;
}

/** Griglia comune per posizioni e durate: evita differenze di arrotondamento tra parti. */
export const TICKS_PER_BEAT = 10080;
export function snap(beats: number): number {
  return Math.round(beats * TICKS_PER_BEAT) / TICKS_PER_BEAT;
}

export interface KeyInfo {
  /** Numero di diesis (positivo) o bemolli (negativo). */
  fifths: number;
  mode: 'major' | 'minor';
  /** true se la tonalità è dichiarata, unica e in un modo riconosciuto. */
  reliable: boolean;
}

/**
 * info: nota informativa. warning: qualcosa è stato ignorato o semplificato.
 * sequence: il file contiene elementi (ritornelli, salti) che cambiano l'ordine di
 * esecuzione e non sono gestiti: la pratica richiede una conferma esplicita.
 */
export type IssueSeverity = 'info' | 'warning' | 'sequence';

export interface ScoreIssue {
  code: string;
  severity: IssueSeverity;
  message: string;
  /** Numeri di battuta coinvolti, se noti. */
  measures?: number[];
}

export interface Score {
  title: string;
  composer?: string;
  /** Tempo di riferimento in semiminime al minuto. */
  tempoBpm: number;
  key: KeyInfo;
  measures: Measure[];
  /** Note e pause ordinate per attacco. */
  notes: ScoreNote[];
  staves: StaffInfo[];
  /** Durata totale in battiti. */
  totalBeats: number;
  issues: ScoreIssue[];
  /** Da dove viene il modello: decide se lo spartito è affidabile. */
  origin: 'musicxml' | 'midi';
  /** Solo MIDI: ritmo e pause sono stati trascritti, quindi lo spartito si può mostrare. */
  notated?: boolean;
  /** Semitoni di trasposizione applicati rispetto all'originale. */
  transposedBy: number;
  /**
   * Presente solo se il brano scritto contiene ritornelli o un Da Capo: un segno per ogni battuta
   * scritta. `measures` e `notes` sono già svolti; questo serve a ridisegnare lo spartito com'è scritto.
   */
  form?: { marks: FormMark[] };
  /** Segni di dinamica, se lo spartito ne ha. */
  dynamics?: ScoreDynamics;
}

/** Un punto della pratica: un insieme di note da attaccare insieme, oppure una pausa. */
export interface PracticeStep {
  /** Identificatore stabile basato sulla posizione musicale. */
  id: string;
  index: number;
  onset: number;
  measureIndex: number;
  measureNumber: number;
  /** Altezze MIDI attese (ordinate, senza duplicati). Vuoto per le pause. */
  midis: number[];
  noteIds: string[];
  isRest: boolean;
  /** Durata in battiti fino allo step successivo (o fine brano). */
  duration: number;
  /** Mano e diteggiatura per altezza, quando disponibili. */
  hands: Record<number, Hand>;
  fingerings: Record<number, number>;
}

export const EPS = 1e-6;

/** true se il brano contiene ritornelli o salti non eseguiti dal motore. */
export function hasSequenceIssues(score: Score): boolean {
  return score.issues.some((i) => i.severity === 'sequence');
}
