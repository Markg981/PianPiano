import { SESSION_DEFAULTS } from '../config';
import type { AgeBand, LearnerProfile } from '../storage/types';

/**
 * Come cambia il percorso con l'età. Sono scelte didattiche raccolte in un posto solo:
 * i più piccoli imparano per imitazione e gioco, i bambini che leggono hanno tappe brevi
 * e varie, ragazzi e adulti il percorso completo.
 */
export interface AgePlan {
  /** Viaggio a tappe con mascotte, stelle e figurine al posto dell'app completa. */
  kidShell: boolean;
  /** Sa leggere le istruzioni: se no, le dice la voce e i testi sono minimi. */
  reads: boolean;
  /** Durata proposta di una sessione, in minuti. */
  minutes: number;
  /** Fattore sul tempo degli esercizi delle lezioni: mani piccole, tempi più comodi. */
  tempo: number;
  /** Variante dei testi delle lezioni. */
  text: 'child' | 'full';
  /** Viaggio usato nella schermata dei bambini. */
  journey: 'little' | 'child';
}

export const AGE_PLANS: Record<AgeBand, AgePlan> = {
  little: { kidShell: true, reads: false, minutes: SESSION_DEFAULTS.little, tempo: 0.85, text: 'child', journey: 'little' },
  child: { kidShell: true, reads: true, minutes: SESSION_DEFAULTS.child, tempo: 0.9, text: 'child', journey: 'child' },
  teen: { kidShell: false, reads: true, minutes: SESSION_DEFAULTS.teen, tempo: 1, text: 'full', journey: 'child' },
  adult: { kidShell: false, reads: true, minutes: SESSION_DEFAULTS.adult, tempo: 1, text: 'full', journey: 'little' },
};

export const AGE_ORDER: AgeBand[] = ['little', 'child', 'teen', 'adult'];

export function agePlan(profile: Pick<LearnerProfile, 'ageBand'>): AgePlan {
  return AGE_PLANS[profile.ageBand] ?? AGE_PLANS.adult;
}

/** La scelta esplicita (da «Per i grandi» o dalle Impostazioni) prevale sulla fascia d'età. */
export function usesKidShell(profile: Pick<LearnerProfile, 'ageBand' | 'kidMode'>): boolean {
  return profile.kidMode ?? agePlan(profile).kidShell;
}

/** Tempo di un esercizio di lezione per questa fascia, arrotondato al battito. */
export function lessonBpm(bpm: number, band: AgeBand): number {
  return Math.max(40, Math.round(bpm * (AGE_PLANS[band]?.tempo ?? 1)));
}
