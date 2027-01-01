import type { NoteSource } from '../midi/input';
import { MIDDLE_C } from '../music/pitch';
import type { KeyRange } from '../music/range';
import type { InstrumentPreset } from './presets';
import { tr } from '../i18n';
import { transposeLabel } from '../music/transpose';

/** Come sono fatti i tasti: cambia i consigli delle lezioni, non le note. */
export type KeyAction = 'mini' | 'light' | 'semi' | 'weighted' | 'acoustic' | 'organ';

/**
 * Profilo strumento: descrive UNA tastiera di UN allievo (estensione in numeri MIDI).
 * È distinto sia dalla porta MIDI (che può cambiare nome o passare per un'interfaccia)
 * sia dal profilo dell'allievo (percorso, preferiti e progressi non dipendono dallo strumento).
 */
export interface InstrumentProfile {
  id: string;
  profileId: string;
  name: string;
  /** 'preset': estensione presa da un preset · 'calibrated': estensione ricevuta davvero dai tasti. */
  kind: 'preset' | 'calibrated';
  presetId: string | null;
  lowest: number;
  highest: number;
  /** Numero MIDI ricevuto premendo il Do centrale (60 se lo strumento non è trasposto). */
  middleC: number | null;
  /** Ultima porta usata con questo strumento: solo un aiuto per riagganciarla. */
  portId: string | null;
  portName: string | null;
  calibratedAt: number | null;
  /**
   * Come è stata ottenuta l'estensione calibrata: 'midi' = dai tasti dello strumento collegato;
   * 'manual' = indicata sulla tastiera a schermo (nessun dato ricevuto dallo strumento).
   * Assente nei dati salvati prima di questa distinzione.
   */
  calibratedBy?: 'midi' | 'manual';
  /** Tipo di tasti, risposta al tocco e pedale. Assenti negli strumenti salvati prima della 0.11. */
  action?: KeyAction;
  touch?: boolean;
  pedal?: boolean;
  /** Ultima modifica di tipo, tocco o pedale: serve a unire due dispositivi. */
  traitsAt?: number;
  createdAt: number;
}

export function newId(prefix: string): string {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${uuid}`;
}

export function instrumentRange(instrument: Pick<InstrumentProfile, 'lowest' | 'highest'>): KeyRange {
  return { lowest: instrument.lowest, highest: instrument.highest };
}

export function instrumentKeyCount(instrument: Pick<InstrumentProfile, 'lowest' | 'highest'>): number {
  return instrument.highest - instrument.lowest + 1;
}

export function instrumentFromPreset(preset: InstrumentPreset, profileId: string, now = Date.now()): InstrumentProfile {
  return {
    id: newId('ins'),
    profileId,
    name: preset.label,
    kind: 'preset',
    presetId: preset.id,
    lowest: preset.lowest,
    highest: preset.highest,
    middleC: null,
    portId: null,
    portName: null,
    calibratedAt: null,
    ...(preset.action ? { action: preset.action, touch: preset.touch, pedal: preset.pedal, traitsAt: now } : {}),
    createdAt: now,
  };
}

/* ---------- Calibrazione ---------- */

export type CalibrationStep = 'lowest' | 'highest' | 'middleC' | 'done';

export interface CalibrationState {
  step: CalibrationStep;
  lowest: number | null;
  highest: number | null;
  middleC: number | null;
  /** Vero se almeno un tasto accettato è stato indicato sulla tastiera a schermo, non ricevuto via MIDI. */
  manual: boolean;
  /** Messaggio da mostrare quando il tasto premuto non è accettabile. */
  error: string | null;
}

/** Una tastiera deve avere almeno un'ottava perché la calibrazione abbia senso. */
export const MIN_CALIBRATED_KEYS = 13;

export function startCalibration(): CalibrationState {
  return { step: 'lowest', lowest: null, highest: null, middleC: null, manual: false, error: null };
}

/**
 * Avanza la calibrazione con il tasto appena premuto (un Note On).
 * `source` dice se il tasto arriva dallo strumento ('midi') o dalla tastiera a schermo ('demo').
 */
export function calibrationNote(state: CalibrationState, midi: number, source: NoteSource = 'midi'): CalibrationState {
  if (!Number.isInteger(midi) || midi < 0 || midi > 127) return state;
  // Solo i numeri arrivati dal cavo MIDI sono una misura: il resto è un'indicazione.
  const manual = state.manual || source !== 'midi';
  switch (state.step) {
    case 'lowest':
      return { ...state, step: 'highest', lowest: midi, manual, error: null };
    case 'highest': {
      const lowest = state.lowest ?? midi;
      if (midi <= lowest) {
        return { ...state, error: tr('Questo tasto non è più acuto del primo. Premi l\'ultimo tasto a destra.') };
      }
      if (midi - lowest + 1 < MIN_CALIBRATED_KEYS) {
        return { ...state, error: tr('I due tasti sono troppo vicini: servono il primo tasto a sinistra e l\'ultimo a destra.') };
      }
      return { ...state, step: 'middleC', highest: midi, manual, error: null };
    }
    case 'middleC': {
      if (state.lowest === null || state.highest === null) return state;
      if (midi < state.lowest || midi > state.highest) {
        return { ...state, error: tr('Questo tasto è fuori dall\'estensione appena rilevata. Riprova oppure salta questo passaggio.') };
      }
      if (midi % 12 !== 0) {
        return { ...state, error: tr('La nota ricevuta non è un Do. Cerca il Do vicino al centro della tastiera oppure salta questo passaggio.') };
      }
      return { ...state, step: 'done', middleC: midi, manual, error: null };
    }
    default:
      return state;
  }
}

/** Il Do centrale è facoltativo: non tutte le tastiere lo hanno (o lo si sa trovare). */
export function skipMiddleC(state: CalibrationState): CalibrationState {
  if (state.step !== 'middleC') return state;
  return { ...state, step: 'done', middleC: null, error: null };
}

/** Torna al passaggio precedente (per correggere un tasto premuto per sbaglio). */
export function calibrationBack(state: CalibrationState): CalibrationState {
  switch (state.step) {
    case 'highest':
      return startCalibration();
    case 'middleC':
      return { ...state, step: 'highest', highest: null, middleC: null, error: null };
    case 'done':
      return { ...state, step: 'middleC', middleC: null, error: null };
    default:
      return state;
  }
}

export interface CalibrationResult {
  lowest: number;
  highest: number;
  middleC: number | null;
  keys: number;
  /** Semitoni di differenza tra il Do centrale ricevuto e MIDI 60 (0 = nessuna trasposizione rilevata). */
  middleCOffset: number | null;
  /** 'manual' se l'estensione è stata indicata a schermo e non ricevuta dallo strumento. */
  by: 'midi' | 'manual';
}

export function calibrationResult(state: CalibrationState): CalibrationResult | null {
  if (state.step !== 'done' || state.lowest === null || state.highest === null) return null;
  return {
    lowest: state.lowest,
    highest: state.highest,
    middleC: state.middleC,
    keys: state.highest - state.lowest + 1,
    middleCOffset: state.middleC === null ? null : state.middleC - MIDDLE_C,
    by: state.manual ? 'manual' : 'midi',
  };
}

/** Applica l'estensione ricevuta dai tasti a uno strumento esistente (ricalibrazione) o nuovo. */
export function applyCalibration(
  base: InstrumentProfile | { profileId: string; name: string },
  result: CalibrationResult,
  now = Date.now(),
): InstrumentProfile {
  const existing = 'id' in base ? base : null;
  return {
    ...(existing?.action !== undefined || existing?.touch !== undefined || existing?.pedal !== undefined
      ? { action: existing.action, touch: existing.touch, pedal: existing.pedal, traitsAt: existing.traitsAt }
      : {}),
    id: existing?.id ?? newId('ins'),
    profileId: base.profileId,
    name: base.name,
    kind: 'calibrated',
    presetId: existing?.presetId ?? null,
    lowest: result.lowest,
    highest: result.highest,
    middleC: result.middleC,
    portId: existing?.portId ?? null,
    portName: existing?.portName ?? null,
    calibratedAt: now,
    calibratedBy: result.by,
    createdAt: existing?.createdAt ?? now,
  };
}

/** Avviso da mostrare quando il Do centrale ricevuto non è MIDI 60. */
export function middleCWarning(offset: number | null): string | null {
  if (offset === null || offset === 0) return null;
  const amount = transposeLabel(offset);
  return tr('Il Do che hai premuto arriva {0} rispetto al Do centrale (MIDI 60). Sullo strumento è probabilmente attiva una trasposizione o un cambio d\'ottava: riportala a zero e ricalibra, oppure verifica di aver premuto il Do giusto.', amount);
}
