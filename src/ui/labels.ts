import { bandOf, BANDS } from '../music/difficulty';
import type { GuideView, PracticeMode } from '../engine/types';
import type { HandSelection } from '../music/model';
import type { AgeBand, Experience, Goal, KeyLabelMode } from '../storage/types';
import { localeTag, tr } from '../i18n';

/**
 * Testi condivisi dell'interfaccia. La fascia d'età decide tono, durata delle sessioni e
 * forma del percorso (vedi course/ages); il livello dipende da come si suona.
 */

export const AGE_LABELS: Record<AgeBand, string> = {
  little: tr('Bambino/a piccolo/a (4–6 anni)'),
  child: tr('Bambino/a (7–11 anni)'),
  teen: tr('Ragazzo/a (12–17 anni)'),
  adult: tr('Adulto/a'),
};

export const AGE_SHORT: Record<AgeBand, string> = { little: tr('4–6 anni'), child: tr('7–11 anni'), teen: tr('Ragazzo/a'), adult: tr('Adulto/a') };

/** Che cosa cambia nel percorso per ogni fascia. */
export const AGE_NOTES: Record<AgeBand, string> = {
  little: tr('Impara giocando, con la voce e i colori: non serve saper leggere. Sessioni di 5 minuti.'),
  child: tr('Un viaggio a tappe con giochi, lezioni brevi, stelle e figurine. Sessioni di 10 minuti.'),
  teen: tr('Il percorso completo, con traguardi da raggiungere. Sessioni di 15 minuti.'),
  adult: tr('Il percorso completo, con tutti gli strumenti di studio e traguardi. Sessioni di 20 minuti.'),
};

export const EXPERIENCE_LABELS: Record<Experience, string> = {
  none: tr('Non ho mai suonato'),
  some: tr('Ho provato un po’ da solo/a'),
  returning: tr('Ho studiato in passato e riprendo'),
  reader: tr('So già leggere un po’ le note'),
};

export const GOAL_LABELS: Record<Goal, string> = {
  songs: tr('Suonare brani che mi piacciono'),
  reading: tr('Imparare a leggere lo spartito'),
  accompany: tr('Accompagnare con gli accordi'),
  explore: tr('Esplorare senza un obiettivo preciso'),
};

export const MODE_LABELS: Record<PracticeMode, string> = { wait: tr('Aspetta che suoni'), timed: tr('A tempo') };
export const VIEW_LABELS: Record<GuideView, string> = { keys: tr('Tasti'), score: tr('Spartito'), both: tr('Entrambi') };
export const HANDS_LABELS: Record<HandSelection, string> = { R: tr('Mano destra'), L: tr('Mano sinistra'), both: tr('Due mani') };
export const KEY_LABEL_MODES: Record<KeyLabelMode, string> = { names: tr('Nomi'), degrees: tr('Gradi'), off: tr('Nessuna') };

export const MINUTES_OPTIONS = [5, 10, 15, 20, 30];

interface Tone {
  greeting: (name: string) => string;
  nextLesson: string;
  wellDone: string;
  tryAgain: string;
  noPenalty: string;
}

const CHILD_TONE: Tone = {
  greeting: (n) => tr('Ciao {0}!', n),
  nextLesson: tr('La tua prossima lezione'),
  wellDone: tr('Ben fatto!'),
  tryAgain: tr('Riproviamo insieme, con calma.'),
  noPenalty: tr('Andare piano va benissimo: così le dita imparano meglio.'),
};

const TONES: Record<AgeBand, Tone> = {
  little: CHILD_TONE,
  child: {
    greeting: (n) => tr('Ciao {0}!', n),
    nextLesson: tr('La tua prossima lezione'),
    wellDone: tr('Ben fatto!'),
    tryAgain: tr('Riproviamo insieme, con calma.'),
    noPenalty: tr('Andare piano va benissimo: così le dita imparano meglio.'),
  },
  teen: {
    greeting: (n) => tr('Ciao {0}', n),
    nextLesson: tr('La tua prossima lezione'),
    wellDone: tr('Ottimo lavoro.'),
    tryAgain: tr('Riprova: un passaggio alla volta.'),
    noPenalty: tr('Rallentare non costa nulla: è il modo più veloce per imparare.'),
  },
  adult: {
    greeting: (n) => tr('Ciao {0}', n),
    nextLesson: tr('La tua prossima lezione'),
    wellDone: tr('Ben fatto.'),
    tryAgain: tr('Riprova con calma, un passaggio alla volta.'),
    noPenalty: tr('Rallentare o chiedere un aiuto non abbassa il risultato: conta la regolarità.'),
  },
};

export function tone(age: AgeBand): Tone {
  return TONES[age];
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return tr('{0} s', s);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? tr('{0} min', m) : tr('{0} min {1} s', m, r);
}

export function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function levelLabel(level: number): string {
  const band = BANDS.find((b) => b.id === bandOf(level));
  return `${band?.label ?? ''} · ${level}/10`;
}

export { plural } from '../i18n';
