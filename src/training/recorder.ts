import type { PreviewEvent } from '../audio/synth';
import type { NoteEvent } from '../midi/input';
import type { Recording } from '../storage/types';

type Notes = Recording['notes'];
const MAX_NOTES = 20000;

/** Raccoglie ciò che si suona, forza compresa. L'orario è quello dei messaggi MIDI. */
export class Recorder {
  private notes: Notes = [];
  private open = new Map<number, number>();
  private t0: number | null = null;

  start(): void {
    this.notes = [];
    this.open.clear();
    this.t0 = null;
  }

  add(e: Pick<NoteEvent, 'type' | 'midi' | 'velocity' | 'timeMs'>): void {
    if (e.type === 'noteOn') {
      if (this.notes.length >= MAX_NOTES) return;
      this.t0 ??= e.timeMs;
      this.close(e.midi, e.timeMs);
      this.open.set(e.midi, this.notes.length);
      this.notes.push([Math.max(0, (e.timeMs - this.t0) / 1000), 0, e.midi, e.velocity]);
    } else this.close(e.midi, e.timeMs);
  }

  private close(midi: number, at: number): void {
    const i = this.open.get(midi);
    if (i === undefined || this.t0 === null) return;
    this.notes[i][1] = Math.max(0.05, (at - this.t0) / 1000 - this.notes[i][0]);
    this.open.delete(midi);
  }

  get count(): number {
    return this.notes.length;
  }

  /** Copia di quanto suonato; i tasti ancora giù finiscono adesso. */
  take(now: number): { notes: Notes; durationSec: number } {
    for (const midi of [...this.open.keys()]) this.close(midi, now);
    const notes = this.notes.map((n): Notes[number] => [Math.round(n[0] * 1000) / 1000, Math.round(n[1] * 1000) / 1000, n[2], n[3]]);
    return { notes, durationSec: Math.max(0, ...notes.map((n) => n[0] + n[1])) };
  }
}

export const recordingEvents = (r: Pick<Recording, 'notes'>): PreviewEvent[] =>
  r.notes.map(([startSec, durSec, midi, velocity]) => ({ startSec, durSec, midi, velocity }));
