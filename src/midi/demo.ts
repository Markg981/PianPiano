/**
 * Modalità demo: la tastiera del computer suona un'ottava della tastiera virtuale.
 * Si usa `KeyboardEvent.code` (posizione fisica del tasto), quindi la mappa vale
 * anche su layout diversi da quello italiano.
 *
 *   tasti neri:   W E   T Y U
 *   tasti bianchi: A S D F G H J K   → Do Re Mi Fa Sol La Si Do
 *   Z / X: ottava giù / su
 */
export const DEMO_KEY_OFFSETS: Record<string, number> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
};

export const DEMO_OCTAVE_DOWN = 'KeyZ';
export const DEMO_OCTAVE_UP = 'KeyX';

/** Lettera stampata sul tasto del computer (layout QWERTY), per l'etichetta sulla tastiera virtuale. */
export function demoKeyLabel(code: string): string {
  return code.replace('Key', '');
}

/** Numero MIDI suonato da un tasto del computer, dato il Do di partenza. */
export function demoMidiForCode(code: string, baseC: number): number | null {
  const offset = DEMO_KEY_OFFSETS[code];
  if (offset === undefined) return null;
  const midi = baseC + offset;
  return midi >= 0 && midi <= 127 ? midi : null;
}

/** Tasto del computer che suona una certa nota (per mostrarlo sulla tastiera virtuale). */
export function demoCodeForMidi(midi: number, baseC: number): string | null {
  const offset = midi - baseC;
  const entry = Object.entries(DEMO_KEY_OFFSETS).find(([, o]) => o === offset);
  return entry ? entry[0] : null;
}

/** Sposta il Do di partenza di un'ottava restando nell'estensione indicata. */
export function shiftDemoBase(baseC: number, direction: -1 | 1, lowest: number, highest: number): number {
  const next = baseC + direction * 12;
  if (next < lowest - 11 || next > highest) return baseC;
  return Math.max(0, Math.min(120, next));
}
