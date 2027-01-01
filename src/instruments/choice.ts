import { mod } from '../music/pitch';
import { tr } from '../i18n';
import { INSTRUMENT_PRESETS, suggestPresetForPort } from './presets';
import { MIN_CALIBRATED_KEYS, newId, type InstrumentProfile, type KeyAction } from './profile';

/**
 * Descrivere una tastiera qualsiasi: marca e modello a parole, quanti tasti, da dove parte, di che
 * tipo sono. L'app non ha bisogno di conoscere il modello: le bastano questi dati, e dove conta
 * («Misura l'estensione») li prende dai tasti veri.
 */
export interface KeyboardChoice {
  name: string;
  keys: number;
  /** Classe di altezza del primo tasto a sinistra (0 = Do); null: la più comune per quei tasti. */
  first: number | null;
  action?: KeyAction;
  touch?: boolean;
  pedal?: boolean;
}

export const MIN_KEYS = MIN_CALIBRATED_KEYS;
/** I pianoforti più grandi hanno 108 tasti. */
export const MAX_KEYS = 108;
export const COMMON_KEYS = [25, 32, 37, 44, 49, 54, 61, 73, 76, 88];
/** Solo suggerimenti per scrivere più in fretta: vale qualunque marca. */
export const BRANDS = ['Yamaha', 'Casio', 'Roland', 'Korg', 'Kawai', 'Nord', 'Kurzweil', 'Alesis', 'Arturia', 'Novation', 'Akai', 'M-Audio', 'Native Instruments', 'Nektar', 'Medeli', 'Thomann', 'Donner', 'Hammond', 'Steinway & Sons', 'Bösendorfer', 'Bechstein', 'Petrof'];
export const DEFAULT_CHOICE: KeyboardChoice = { name: '', keys: 61, first: null };

/** Primi tasti tipici dei formati più diffusi; per gli altri si parte dal Do che li centra meglio. */
const TYPICAL: Record<number, number> = { 44: 41, 85: 21, 97: 12, 102: 12, 108: 12 };
const CENTER = 64;
export const validKeys = (n: number): boolean => Number.isInteger(n) && n >= MIN_KEYS && n <= MAX_KEYS;
const clampKeys = (n: number) => Math.max(MIN_KEYS, Math.min(MAX_KEYS, Math.round(n) || DEFAULT_CHOICE.keys));

/** L'ottava giusta per un primo tasto: quella che tiene il centro della tastiera vicino al Do centrale. */
function centered(keys: number, pc: number): number {
  let best = pc;
  for (let low = pc; low <= 60 && low + keys - 1 <= 127; low += 12) {
    // Prima di tutto il Do centrale deve esserci: il corso parte da lì.
    if (best + keys - 1 < 60 || Math.abs(low + (keys - 1) / 2 - CENTER) < Math.abs(best + (keys - 1) / 2 - CENTER)) best = low;
  }
  return best;
}
export function typicalLowest(keys: number): number {
  return INSTRUMENT_PRESETS.find((p) => p.generic && p.keys === keys)?.lowest ?? TYPICAL[keys] ?? centered(keys, 0);
}
export function choiceRange(c: Pick<KeyboardChoice, 'keys' | 'first'>): { lowest: number; highest: number } {
  const keys = clampKeys(c.keys);
  const typical = typicalLowest(keys);
  const lowest = c.first === null || mod(typical, 12) === c.first ? typical : centered(keys, c.first);
  return { lowest, highest: lowest + keys - 1 };
}

/** Un modello che conosciamo, riconosciuto dal nome scritto o da quello della porta, riempie il resto. */
export function choiceFromName(name: string, current: KeyboardChoice): KeyboardChoice {
  const preset = suggestPresetForPort(name);
  // Solo appena il modello si riconosce: poi chi scrive può correggere il resto.
  return preset && preset.id !== suggestPresetForPort(current.name)?.id ? { name, keys: preset.keys, first: null, action: preset.action, touch: preset.touch, pedal: preset.pedal } : { ...current, name };
}

export function instrumentFromChoice(c: KeyboardChoice, profileId: string, now = Date.now()): InstrumentProfile {
  const { lowest, highest } = choiceRange(c);
  const name = c.name.trim();
  const model = suggestPresetForPort(name);
  return {
    id: newId('ins'), profileId, name: name || tr('Tastiera da {0} tasti', highest - lowest + 1), kind: 'preset', presetId: model && model.lowest === lowest && model.highest === highest ? model.id : null,
    lowest, highest, middleC: null, portId: null, portName: null, calibratedAt: null,
    ...(c.action ? { action: c.action, touch: c.touch, pedal: c.pedal, traitsAt: now } : {}),
    createdAt: now,
  };
}
