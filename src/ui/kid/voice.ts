import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { currentLocale, localeTag, tr } from '../../i18n';

let enabled = true;
let chosen: string | null = null;
let rate = 0.95;
/** Chi vuole sapere quando la voce sta parlando (il microfono: quella voce non è l'allievo che suona). */
let listener: ((speaking: boolean) => void) | null = null;

export function setSpeechListener(fn: ((speaking: boolean) => void) | null): void {
  listener = fn;
}

/** Velocità tra cui scegliere: i piccoli capiscono meglio una voce che non corre. */
export const VOICE_RATES: Array<{ value: number; label: string }> = [
  { value: 0.8, label: tr('Lenta') },
  { value: 0.95, label: tr('Normale') },
  { value: 1.1, label: tr('Svelta') },
];

/** Accende o spegne la voce per tutto il viaggio (lo decidono i grandi). */
export function setVoice(on: boolean): void {
  enabled = on;
  if (!on && typeof window !== 'undefined') window.speechSynthesis?.cancel();
}

/** Quale voce usare (null: la prima che c'è nella lingua dell'app) e a che velocità. */
export function setVoiceStyle(name: string | null, speed: number | undefined): void {
  chosen = name;
  rate = VOICE_RATES.some((r) => r.value === speed) ? (speed as number) : 0.95;
}

const synthesis = (): SpeechSynthesis | undefined => (typeof window === 'undefined' ? undefined : window.speechSynthesis);

/**
 * Le voci nella lingua dell'app installate nel computer o offerte dal browser. Prima quelle del
 * paese giusto (portoghese del Brasile, inglese americano), poi le altre della stessa lingua.
 */
export function appVoices(): SpeechSynthesisVoice[] {
  const lang = currentLocale();
  const tag = localeTag().toLowerCase();
  const code = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
  const voices = (synthesis()?.getVoices() ?? []).filter((v) => code(v).split('-')[0] === lang);
  return [...voices.filter((v) => code(v) === tag), ...voices.filter((v) => code(v) !== tag)];
}

/** La voce scelta se esiste ancora, altrimenti la prima nella lingua dell'app. */
export function pickVoice(voices: readonly SpeechSynthesisVoice[], name: string | null): SpeechSynthesisVoice | undefined {
  return voices.find((v) => v.name === name) ?? voices[0];
}

/** Legge ad alta voce con le voci del computer. Senza voci nella lingua dell'app resta il testo grande. */
export function speak(text: string, force = false): void {
  const s = synthesis();
  if (!s || (!enabled && !force) || !text) return;
  s.cancel();
  const voice = pickVoice(appVoices(), chosen);
  // Voci installate ma nessuna nella lingua dell'app: una voce straniera storpierebbe le parole, meglio il solo fumetto.
  // Se invece l'elenco è ancora vuoto (il browser lo carica in ritardo) si lascia scegliere al browser in base alla lingua.
  if (!voice && s.getVoices().length > 0) return;
  const u = new SpeechSynthesisUtterance(text.replace(/[«»“”„"]/g, ''));
  u.lang = localeTag();
  if (voice) u.voice = voice;
  u.rate = rate;
  current = u;
  const over = () => {
    if (current !== u) return;
    current = null;
    listener?.(false);
  };
  u.onend = over;
  u.onerror = over;
  listener?.(true);
  s.speak(u);
}

/** La frase che si sta dicendo: serve a capire quando la voce ha finito davvero. */
let current: SpeechSynthesisUtterance | null = null;

export function hush(): void {
  synthesis()?.cancel();
  if (current) {
    current = null;
    listener?.(false);
  }
}

/** Dice la frase quando cambia; restituisce la funzione per farla ripetere. */
export function useVoice(text: string): () => void {
  useEffect(() => {
    if (text) speak(text);
  }, [text]);
  useEffect(() => hush, []);
  return useCallback(() => speak(text), [text]);
}

// Il browser carica l'elenco delle voci in ritardo: chi lo mostra deve aggiornarsi quando arriva.
let names = '';
const subscribe = (fn: () => void): (() => void) => {
  const s = synthesis();
  s?.addEventListener?.('voiceschanged', fn);
  return () => s?.removeEventListener?.('voiceschanged', fn);
};
const snapshot = (): string => {
  const next = appVoices()
    .map((v) => v.name)
    .join('\n');
  if (next !== names) names = next;
  return names;
};

/** Nomi delle voci disponibili nella lingua dell'app, aggiornati quando il browser finisce di caricarle. */
export function useVoiceNames(): string[] {
  const joined = useSyncExternalStore(subscribe, snapshot, () => '');
  return joined ? joined.split('\n') : [];
}
