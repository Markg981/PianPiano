/**
 * Lettura dei messaggi MIDI grezzi. Nessuna dipendenza dal browser: si prova senza tastiera.
 *
 * - Note On con velocity 0 equivale a Note Off (molti strumenti lo usano).
 * - Il pedale di risonanza (CC 64) è un messaggio a parte: non è mai una nota.
 * - Clock, Active Sensing e gli altri messaggi di sistema vengono riconosciuti e ignorati.
 */
export type MidiMessage =
  | { type: 'noteOn'; channel: number; midi: number; velocity: number }
  | { type: 'noteOff'; channel: number; midi: number; velocity: number }
  | { type: 'sustain'; channel: number; down: boolean; value: number }
  | { type: 'allNotesOff'; channel: number }
  | { type: 'other'; status: number };

const SUSTAIN_CC = 64;
const ALL_SOUND_OFF_CC = 120;
const ALL_NOTES_OFF_CC = 123;

export function parseMidiMessage(data: ArrayLike<number> | null | undefined): MidiMessage | null {
  if (!data || data.length === 0) return null;
  const status = data[0];
  if (status < 0x80) return null; // byte di dati senza stato: non interpretabile
  if (status >= 0xf0) return { type: 'other', status }; // sistema: clock, start/stop, active sensing, SysEx

  const kind = status & 0xf0;
  const channel = (status & 0x0f) + 1; // canali 1–16

  if (kind === 0x90 || kind === 0x80) {
    if (data.length < 3) return null;
    const midi = data[1] & 0x7f;
    const velocity = data[2] & 0x7f;
    if (kind === 0x90 && velocity > 0) return { type: 'noteOn', channel, midi, velocity };
    return { type: 'noteOff', channel, midi, velocity };
  }

  if (kind === 0xb0) {
    if (data.length < 3) return null;
    const controller = data[1] & 0x7f;
    const value = data[2] & 0x7f;
    if (controller === SUSTAIN_CC) return { type: 'sustain', channel, down: value >= 64, value };
    if (controller === ALL_NOTES_OFF_CC || controller === ALL_SOUND_OFF_CC) return { type: 'allNotesOff', channel };
  }

  return { type: 'other', status };
}

/** Costruttori di messaggi, usati dai test e dagli ingressi simulati. */
export const midiBytes = {
  noteOn: (midi: number, velocity = 80, channel = 1): number[] => [0x90 | (channel - 1), midi, velocity],
  noteOff: (midi: number, channel = 1, velocity = 64): number[] => [0x80 | (channel - 1), midi, velocity],
  sustain: (down: boolean, channel = 1): number[] => [0xb0 | (channel - 1), SUSTAIN_CC, down ? 127 : 0],
  clock: (): number[] => [0xf8],
  activeSensing: (): number[] => [0xfe],
};
