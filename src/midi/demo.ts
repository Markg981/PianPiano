/**
 * Modalità demo: la tastiera del computer suona un'ottava della tastiera virtuale.
 * Si usa `KeyboardEvent.code` (posizione fisica del tasto), quindi la mappa vale
 * anche su layout diversi da quello italiano.
 *
 *   tasti neri:   W E   T Y U
 *   tasti bianchi: A S D F G H J K   → Do Re Mi Fa Sol La Si Do
 *   Z / X: ottava giù / su
 *
 * Le lettere mostrate sono quelle stampate sui tasti: su una tastiera tedesca la Y e la Z sono
 * scambiate, su una francese al posto di A, W e Z ci sono Q, Z e W.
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

type LayoutMap = { get(code: string): string | undefined };
let layout: LayoutMap | null = null;

/**
 * Chiede al browser quali lettere sono stampate sui tasti di questo computer: su una tastiera
 * tedesca o francese non sono quelle del layout QWERTY. Lo sanno dire Chrome ed Edge; altrove
 * restano le lettere QWERTY.
 */
export async function loadKeyboardLayout(): Promise<void> {
  try {
    const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<LayoutMap> } }).keyboard;
    layout = (await keyboard?.getLayoutMap?.()) ?? null;
  } catch {
    layout = null;
  }
}

/** Per i test: imposta le lettere come se le avesse dette il browser. */
export function setKeyboardLayout(map: LayoutMap | null): void {
  layout = map;
}

/** Lettera stampata sul tasto del computer, per l'etichetta sulla tastiera virtuale e per le istruzioni. */
export function demoKeyLabel(code: string): string {
  const printed = layout?.get(code);
  return printed && /^\p{L}$/u.test(printed) ? printed.toUpperCase() : code.replace('Key', '');
}

const WHITE_CODES = Object.keys(DEMO_KEY_OFFSETS).filter((code) => [0, 2, 4, 5, 7, 9, 11, 12].includes(DEMO_KEY_OFFSETS[code]));
const BLACK_CODES = Object.keys(DEMO_KEY_OFFSETS).filter((code) => !WHITE_CODES.includes(code));

/** Le lettere da scrivere nelle istruzioni: tasti bianchi, tasti neri, ottava giù e ottava su. */
export function demoKeyLetters(): { white: string; black: string; down: string; up: string } {
  return {
    white: WHITE_CODES.map(demoKeyLabel).join(' '),
    black: BLACK_CODES.map(demoKeyLabel).join(' '),
    down: demoKeyLabel(DEMO_OCTAVE_DOWN),
    up: demoKeyLabel(DEMO_OCTAVE_UP),
  };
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
