/** Scrive un'esecuzione in un file MIDI standard (formato 0), leggibile da qualunque programma. */

const TICKS_PER_QUARTER = 480;
const BPM = 120;
const TICKS_PER_SECOND = (TICKS_PER_QUARTER * BPM) / 60;

function varLen(value: number): number[] {
  const out = [value & 0x7f];
  for (let v = value >>> 7; v > 0; v >>>= 7) out.unshift((v & 0x7f) | 0x80);
  return out;
}
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** `notes`: [inizio in secondi, durata, tasto MIDI, forza]. Il tempo è fisso a 120: conta la posizione, non la battuta. */
export function writeMidi(notes: ReadonlyArray<readonly [number, number, number, number]>, title = ''): Uint8Array<ArrayBuffer> {
  const events: Array<{ at: number; off: boolean; bytes: number[] }> = [];
  for (const [start, dur, midi, velocity] of notes) {
    const on = Math.max(0, Math.round(start * TICKS_PER_SECOND));
    const off = Math.max(on + 1, Math.round((start + dur) * TICKS_PER_SECOND));
    events.push({ at: on, off: false, bytes: [0x90, midi & 127, Math.max(1, Math.min(127, Math.round(velocity)))] });
    events.push({ at: off, off: true, bytes: [0x80, midi & 127, 0] });
  }
  // A parità di istante prima si lascia, poi si preme: le note ribattute restano due.
  events.sort((a, b) => a.at - b.at || Number(b.off) - Number(a.off) || a.bytes[1] - b.bytes[1]);
  const name = [...new TextEncoder().encode(title)].slice(0, 120);
  const usPerQuarter = 60_000_000 / BPM;
  const track = [0, 0xff, 0x03, ...varLen(name.length), ...name, 0, 0xff, 0x51, 3, ...u32(usPerQuarter).slice(1), 0, 0xc0, 0];
  let last = 0;
  for (const e of events) {
    track.push(...varLen(e.at - last), ...e.bytes);
    last = e.at;
  }
  track.push(0, 0xff, 0x2f, 0);
  return Uint8Array.from([...ascii('MThd'), ...u32(6), 0, 0, 0, 1, TICKS_PER_QUARTER >> 8, TICKS_PER_QUARTER & 255, ...ascii('MTrk'), ...u32(track.length), ...track]);
}
