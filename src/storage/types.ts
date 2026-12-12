import type { AttemptResult, GuideView, PracticeMode } from '../engine/types';
import type { InstrumentProfile } from '../instruments/profile';
import type { Hand, HandSelection, Score } from '../music/model';
import type { NoteNaming } from '../music/pitch';

/** Fascia d'età: serve solo ad adattare tono e durata delle sessioni. Mai la data di nascita. */
export type AgeBand = 'child' | 'teen' | 'adult';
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
  metronome: boolean;
  /** Suono dell'app quando si preme un tasto (da spegnere se la tastiera suona già da sola). */
  keySound: boolean;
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
}

export type AttemptTargetKind = 'piece' | 'lesson' | 'assessment';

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
  format: 'musicxml' | 'midi';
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
}
