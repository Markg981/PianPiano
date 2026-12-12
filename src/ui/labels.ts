import type { GuideView, PracticeMode } from '../engine/types';
import type { HandSelection } from '../music/model';
import type { AgeBand, Experience, Goal, KeyLabelMode } from '../storage/types';

/**
 * Testi condivisi dell'interfaccia. La fascia d'età cambia solo il tono e la durata
 * proposta delle sessioni: non decide mai il livello.
 */

export const AGE_LABELS: Record<AgeBand, string> = {
  child: 'Bambino/a (fino a 11 anni circa)',
  teen: 'Ragazzo/a (12–17 anni circa)',
  adult: 'Adulto/a',
};

export const AGE_SHORT: Record<AgeBand, string> = { child: 'Bambino/a', teen: 'Ragazzo/a', adult: 'Adulto/a' };

export const EXPERIENCE_LABELS: Record<Experience, string> = {
  none: 'Non ho mai suonato',
  some: 'Ho provato un po’ da solo/a',
  returning: 'Ho studiato in passato e riprendo',
  reader: 'So già leggere un po’ le note',
};

export const GOAL_LABELS: Record<Goal, string> = {
  songs: 'Suonare brani che mi piacciono',
  reading: 'Imparare a leggere lo spartito',
  accompany: 'Accompagnare con gli accordi',
  explore: 'Esplorare senza un obiettivo preciso',
};

export const MODE_LABELS: Record<PracticeMode, string> = { wait: 'Aspetta che suoni', timed: 'A tempo' };
export const VIEW_LABELS: Record<GuideView, string> = { keys: 'Tasti', score: 'Spartito', both: 'Entrambi' };
export const HANDS_LABELS: Record<HandSelection, string> = { R: 'Mano destra', L: 'Mano sinistra', both: 'Due mani' };
export const KEY_LABEL_MODES: Record<KeyLabelMode, string> = { names: 'Nomi', degrees: 'Gradi', off: 'Nessuna' };

export const MINUTES_OPTIONS = [5, 10, 15, 20, 30];

interface Tone {
  greeting: (name: string) => string;
  nextLesson: string;
  wellDone: string;
  tryAgain: string;
  noPenalty: string;
}

const TONES: Record<AgeBand, Tone> = {
  child: {
    greeting: (n) => `Ciao ${n}!`,
    nextLesson: 'La tua prossima lezione',
    wellDone: 'Ben fatto!',
    tryAgain: 'Riproviamo insieme, con calma.',
    noPenalty: 'Andare piano va benissimo: così le dita imparano meglio.',
  },
  teen: {
    greeting: (n) => `Ciao ${n}`,
    nextLesson: 'La tua prossima lezione',
    wellDone: 'Ottimo lavoro.',
    tryAgain: 'Riprova: un passaggio alla volta.',
    noPenalty: 'Rallentare non costa nulla: è il modo più veloce per imparare.',
  },
  adult: {
    greeting: (n) => `Ciao ${n}`,
    nextLesson: 'La tua prossima lezione',
    wellDone: 'Ben fatto.',
    tryAgain: 'Riprova con calma, un passaggio alla volta.',
    noPenalty: 'Rallentare o chiedere un aiuto non abbassa il risultato: conta la regolarità.',
  },
};

export function tone(age: AgeBand): Tone {
  return TONES[age];
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? `${m} min` : `${m} min ${r} s`;
}

export function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function levelLabel(level: number | null): string {
  if (level === null) return 'Livello non indicato';
  return `Livello ${level}`;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
