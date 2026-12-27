import { ASSESSMENT_CONFIG } from '../config';
import type { AssessmentOutcome, Experience } from '../storage/types';
import type { PieceSpec } from './dsl';
import type { FindTarget } from './lessons';
import { tr } from '../i18n';

/**
 * Valutazione iniziale facoltativa (2–5 minuti): trovare alcuni tasti, imitare una
 * sequenza, tenere il battito. La regola che sceglie l'unità di partenza è una funzione
 * pura con soglie in `ASSESSMENT_CONFIG`, e produce sempre una motivazione leggibile.
 *
 * `suggestedUnit` è l'unità come la vede l'allievo (1–7); nel profilo si salva
 * `startUnit = suggestedUnit - 1`.
 */

export const ASSESSMENT_FIND: FindTarget[] = [
  { prompt: tr('Suona un Do qualsiasi'), accept: { pcs: [0] }, hint: tr('Il Do è il bianco subito a sinistra di un gruppo di due neri.') },
  { prompt: tr('Suona il Do centrale'), accept: { midi: 60 }, hint: tr('È il Do più vicino al centro della tastiera.') },
  { prompt: tr('Suona un tasto nero di un gruppo di tre'), accept: { pcs: [6, 8, 10] }, hint: tr('Cerca tre neri vicini.') },
  { prompt: tr('Suona un Sol'), accept: { pcs: [7] }, hint: tr('Il bianco tra il primo e il secondo nero del gruppo di tre.') },
];

export const ASSESSMENT_SEQUENCE: PieceSpec = {
  title: tr('Imita la sequenza'),
  tempo: 72,
  rh: 'C4:q D4:q E4:q D4:q | C4:w',
};

export const ASSESSMENT_RHYTHM: PieceSpec = {
  title: tr('Otto battiti'),
  tempo: 80,
  rh: 'C4:q C4:q C4:q C4:q | C4:q C4:q C4:q C4:q',
};

export const ASSESSMENT_RHYTHM_BPM = 80;

export interface AssessmentInput {
  kind: 'skipped' | 'zero' | 'done';
  experience: Experience;
  keysFound?: number;
  keysAsked?: number;
  sequenceCorrect?: number;
  sequenceTotal?: number;
  sequenceWrong?: number;
  rhythmOnTime?: number;
  rhythmTotal?: number;
}

const EMPTY = {
  keysFound: null,
  keysAsked: null,
  sequenceCorrect: null,
  sequenceTotal: null,
  sequenceWrong: null,
  rhythmOnTime: null,
  rhythmTotal: null,
} as const;

export function evaluateAssessment(
  input: AssessmentInput,
  now: number = Date.now(),
  cfg: typeof ASSESSMENT_CONFIG = ASSESSMENT_CONFIG,
): AssessmentOutcome {
  if (input.kind === 'zero') {
    return {
      takenAt: now,
      kind: 'zero',
      ...EMPTY,
      suggestedUnit: 1,
      reason: tr('Hai scelto di partire da zero: cominciamo dall’orientamento sulla tastiera.'),
    };
  }
  if (input.kind === 'skipped') {
    const unit = input.experience === 'none' ? 1 : input.experience === 'some' ? 2 : 3;
    return {
      takenAt: now,
      kind: 'skipped',
      ...EMPTY,
      suggestedUnit: unit,
      reason: tr('Partenza dall’unità {0} in base a quanto hai dichiarato; puoi cambiarla quando vuoi.', unit),
    };
  }

  const keysFound = input.keysFound ?? 0;
  const keysAsked = input.keysAsked ?? 0;
  const sequenceCorrect = input.sequenceCorrect ?? 0;
  const sequenceTotal = input.sequenceTotal ?? 0;
  const sequenceWrong = input.sequenceWrong ?? 0;
  const rhythmOnTime = input.rhythmOnTime ?? 0;
  const rhythmTotal = input.rhythmTotal ?? 0;

  const keysRatio = keysAsked > 0 ? keysFound / keysAsked : 0;
  const sequenceDone = sequenceTotal > 0 && sequenceCorrect >= sequenceTotal;
  const rhythmRatio = rhythmTotal > 0 ? rhythmOnTime / rhythmTotal : 0;

  let suggestedUnit: number;
  let reason: string;
  if (keysRatio < cfg.keysOkRatio) {
    suggestedUnit = 1;
    reason = tr('Hai trovato {0} tasti su {1}: partiamo dall’orientamento sulla tastiera.', keysFound, keysAsked);
  } else if (!sequenceDone || sequenceWrong > cfg.sequenceMaxWrong) {
    suggestedUnit = 2;
    reason = sequenceDone
      ? tr('Trovi bene i tasti; nella sequenza ci sono state {0} note sbagliate: partiamo dalla posizione della mano.', sequenceWrong)
      : tr('Trovi bene i tasti; la sequenza non è stata completata: partiamo dalla posizione della mano.');
  } else if (rhythmRatio < cfg.rhythmOkRatio) {
    suggestedUnit = 3;
    reason = tr('Tasti e sequenza vanno bene; {0} attacchi su {1} erano a tempo: partiamo dalle prime sequenze e arriviamo presto al ritmo.', rhythmOnTime, rhythmTotal);
  } else {
    suggestedUnit = 4;
    reason = tr('Tasti, sequenza e battito sono sicuri: partiamo dalla lettura delle note.');
  }

  return {
    takenAt: now,
    kind: 'done',
    keysFound,
    keysAsked,
    sequenceCorrect,
    sequenceTotal,
    sequenceWrong,
    rhythmOnTime,
    rhythmTotal,
    suggestedUnit,
    reason,
  };
}
