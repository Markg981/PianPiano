import type { CourseState } from '../course/journey';
import type { AttemptResult, GuideView, PracticeMode } from '../engine/types';
import type { InstrumentProfile } from '../instruments/profile';
import type { Hand, HandSelection, Score } from '../music/model';
import type { AidLevel } from '../training/aids';
import type { DailyItem } from '../training/daily';
import type { Touch } from '../training/dynamics';
import type { EarKind } from '../training/ear';
import type { ReviewItem } from '../training/review';
import type { SightState } from '../training/sight';
import type { NoteNaming } from '../music/pitch';

/**
 * Fascia d'età: decide com'è fatto il percorso (vedi course/ages). Mai la data di nascita.
 * 'little' = 4–6 anni, non legge ancora; 'child' = 7–11; 'teen' = 12–17.
 */
export type AgeBand = 'little' | 'child' | 'teen' | 'adult';
export type Experience = 'none' | 'some' | 'returning' | 'reader';
export type Goal = 'songs' | 'reading' | 'accompany' | 'explore';

export interface AssessmentOutcome {
  takenAt: number;
  /** 'skipped': valutazione saltata · 'zero': "Parto da zero" · 'done': valutazione svolta. */
  kind: 'skipped' | 'zero' | 'done';
  /** Tasti trovati sul totale richiesto. */
  keysFound: number | null;
  keysAsked: number | null;
  /** Sequenza imitata: note giuste sul totale, tasti sbagliati. */
  sequenceCorrect: number | null;
  sequenceTotal: number | null;
  sequenceWrong: number | null;
  /** Prova ritmica: attacchi a tempo sul totale. */
  rhythmOnTime: number | null;
  rhythmTotal: number | null;
  /** Unità del percorso proposta come punto di partenza e spiegazione leggibile. */
  suggestedUnit: number;
  reason: string;
}

export type KeyLabelMode = 'names' | 'degrees' | 'off';

export interface PracticePrefs {
  view: GuideView;
  labels: KeyLabelMode;
  showFingering: boolean;
  /** Mani disegnate sulla tastiera. Assente nei profili creati prima: vale come attivo. */
  showHands?: boolean;
  metronome: boolean;
  /** Quanti aiuti mostrare. Assente: tutti. */
  aid?: AidLevel;
  /** Batteria, basso e accordi in «A tempo». */
  backing?: boolean;
  /** Voce che legge le istruzioni nel viaggio dei bambini. Assente: attiva. */
  voice?: boolean;
  /** Nome della voce italiana scelta. Assente: la prima disponibile. */
  voiceName?: string;
  /** Velocità della voce (vedi VOICE_RATES). Assente: normale. */
  voiceRate?: number;
  /** Suono dell'app quando si preme un tasto (da spegnere se la tastiera suona già da sola). */
  keySound: boolean;
  /** Timbro dell'app. Assente: pianoforte campionato. */
  sound?: 'piano' | 'synth';
}

export interface LearnerProfile {
  id: string;
  name: string;
  ageBand: AgeBand;
  experience: Experience;
  goal: Goal;
  minutesPerSession: number;
  /** Unità del percorso da cui partire (0-based). Modificabile in ogni momento. */
  startUnit: number;
  naming: NoteNaming;
  prefs: PracticePrefs;
  activeInstrumentId: string | null;
  assessment: AssessmentOutcome | null;
  favorites: string[];
  training?: TrainingState;
  /** Viaggio dei bambini al posto dell'app completa. Assente: lo decide la fascia d'età. */
  kidMode?: boolean;
  /** Stelle e figurine del viaggio dei bambini. */
  course?: CourseState;
  /** Traguardi raggiunti: identificatore → momento in cui è successo. */
  milestones?: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

export interface LessonProgress {
  profileId: string;
  lessonId: string;
  status: 'started' | 'completed';
  attempts: number;
  /** Livello di aiuto usato nell'ultimo tentativo: quale guida era visibile. */
  lastView: GuideView | null;
  lastBpm: number | null;
  completedAt: number | null;
  updatedAt: number;
}

export interface PieceProgress {
  profileId: string;
  pieceId: string;
  attempts: number;
  completedWait: boolean;
  completedTimed: boolean;
  /** Miglior rapporto note giuste / note attese in un tentativo completo. */
  bestCorrectRatio: number | null;
  lastBpm: number | null;
  lastHands: HandSelection | null;
  lastMode: PracticeMode | null;
  lastView: GuideView | null;
  /** Trasposizione accettata dall'utente, per strumento (semitoni). Mai applicata da sola. */
  transpositions: Record<string, number>;
  /** Mani corrette dall'utente, per pentagramma. */
  handOverrides: Record<number, Hand> | null;
  lastPlayedAt: number;
  /** Passaggi da ripassare (vedi training/review). */
  reviews?: ReviewItem[];
  /** Tappe superate in «Impara a pezzi». */
  learn?: { done: string[] };
}

/** Esercizi fuori dai brani: livelli raggiunti e scaletta del giorno. */
export interface TrainingState {
  sight?: SightState;
  ear?: Partial<Record<EarKind, number>>;
  /** Velocità più alta superata per ogni esercizio di tecnica. */
  technique?: Record<string, number>;
  touch?: Touch;
  rhythm?: number;
  /** Percorso con le luci: esercizio → stelle (da 1 a 3). */
  lights?: Record<string, number>;
  /** Teoria: capitolo → stelle della prova. */
  theory?: Record<string, number>;
  daily?: { day: string; items: DailyItem[]; done: string[] };
  /** Giorni in cui si è suonato, dal più recente (al massimo 200). */
  days?: string[];
  /** Giorni alla settimana in cui ci si propone di suonare. */
  weekGoal?: number;
}

/** Esecuzione registrata: solo note, niente audio. */
export interface Recording {
  id: string;
  profileId: string;
  /** null per le improvvisazioni libere. */
  pieceId: string | null;
  title: string;
  at: number;
  durationSec: number;
  /** [inizio in secondi, durata, tasto MIDI, velocity] */
  notes: Array<[number, number, number, number]>;
}

/** 'training': allenamento, ripasso e tappe di «Impara a pezzi» (battute numerate dal passaggio). */
export type AttemptTargetKind = 'piece' | 'lesson' | 'assessment' | 'training';

export interface AttemptRecord {
  id: string;
  profileId: string;
  targetKind: AttemptTargetKind;
  /** Identificatore del brano, della lezione o della prova. */
  targetId: string;
  title: string;
  instrumentId: string | null;
  at: number;
  result: AttemptResult;
}

export interface ImportedPiece {
  id: string;
  profileId: string;
  title: string;
  format: 'musicxml' | 'midi' | 'audio';
  fileName: string;
  addedAt: number;
  /** Modello normalizzato: lo spartito viene sempre ridisegnato da qui. */
  score: Score;
}

export type { InstrumentProfile };

/** Contenuto completo dell'archivio locale, usato per esportazione e ripristino. */
export interface BackupData {
  format: string;
  schemaVersion: number;
  exportedAt: string;
  profiles: LearnerProfile[];
  instruments: InstrumentProfile[];
  lessonProgress: LessonProgress[];
  pieceProgress: PieceProgress[];
  attempts: AttemptRecord[];
  importedPieces: ImportedPiece[];
  recordings?: Recording[];
}
