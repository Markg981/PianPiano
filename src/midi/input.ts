import { systemClock, type Clock } from '../engine/types';
import { parseMidiMessage, type MidiMessage } from './messages';

/** Da dove arriva una nota: tastiera MIDI vera, microfono oppure tastiera virtuale/demo. */
export type NoteSource = 'midi' | 'demo' | 'mic';

export interface NoteEvent {
  type: 'noteOn' | 'noteOff';
  midi: number;
  velocity: number;
  /** Canale MIDI 1–16; null per la tastiera virtuale e per il microfono. */
  channel: number | null;
  source: NoteSource;
  timeMs: number;
}

export interface InputSnapshot {
  /**
   * Tasti abbassati (numeri MIDI in ordine crescente). Il pedale non li modifica. Dal microfono
   * sono le note che stanno ancora suonando: un'indicazione, non lo stato esatto dei tasti.
   */
  held: number[];
  sustainDown: boolean;
  lastEvent: NoteEvent | null;
  /** Ultimo Note On ricevuto: è quello mostrato nella prova "Premi un tasto". */
  lastNoteOn: NoteEvent | null;
  noteOnCount: number;
  /** Messaggi ricevuti che non sono note né pedale (clock, altri controlli…): ignorati. */
  ignoredCount: number;
}

/**
 * Punto unico di ingresso delle note. Tastiera MIDI, microfono e tastiera virtuale passano
 * di qui e arrivano allo stesso motore di pratica.
 *
 * Regole:
 * - "tasto abbassato" significa Note On ricevuto e Note Off non ancora ricevuto;
 * - il pedale di risonanza non produce attacchi e non tiene "abbassato" un tasto rilasciato;
 * - alla disconnessione lo stato dei tasti viene azzerato (`clearHeld`).
 */
export class NoteInputHub {
  private readonly heldBy: Record<NoteSource, Set<number>> = { midi: new Set(), demo: new Set(), mic: new Set() };
  private sustain = false;
  private lastEvent: NoteEvent | null = null;
  private lastNoteOn: NoteEvent | null = null;
  private noteOnCount = 0;
  private ignoredCount = 0;
  private snapshot: InputSnapshot;
  private readonly noteListeners = new Set<(e: NoteEvent) => void>();
  private readonly stateListeners = new Set<() => void>();

  constructor(private readonly clock: Clock = systemClock) {
    this.snapshot = this.buildSnapshot();
  }

  /** Riceve ogni Note On / Note Off, nell'ordine di arrivo. */
  onNote(listener: (e: NoteEvent) => void): () => void {
    this.noteListeners.add(listener);
    return () => this.noteListeners.delete(listener);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  };

  getSnapshot = (): InputSnapshot => this.snapshot;

  isHeld(midi: number): boolean {
    return this.heldBy.midi.has(midi) || this.heldBy.demo.has(midi) || this.heldBy.mic.has(midi);
  }

  /** Dati grezzi di una porta MIDI. Restituisce il messaggio riconosciuto (o null). */
  handleMidiData(data: ArrayLike<number> | null | undefined, timeStamp?: number): MidiMessage | null {
    const msg = parseMidiMessage(data);
    if (!msg) return null;
    switch (msg.type) {
      case 'noteOn':
        this.emitNote('noteOn', msg.midi, msg.velocity, msg.channel, 'midi', this.resolveTime(timeStamp));
        break;
      case 'noteOff':
        this.emitNote('noteOff', msg.midi, msg.velocity, msg.channel, 'midi', this.resolveTime(timeStamp));
        break;
      case 'sustain':
        // Solo lo stato del pedale: nessuna nota, nessun tasto "abbassato".
        if (this.sustain !== msg.down) {
          this.sustain = msg.down;
          this.changed();
        }
        break;
      case 'allNotesOff':
        this.clearHeld('midi');
        break;
      default:
        // Il clock arriva decine di volte al secondo: si aggiorna il contatore senza
        // avvisare l'interfaccia, che lo leggerà al prossimo cambiamento vero.
        this.ignoredCount++;
        this.snapshot = { ...this.snapshot, ignoredCount: this.ignoredCount };
        break;
    }
    return msg;
  }

  demoNoteOn(midi: number, velocity = 80): void {
    this.emitNote('noteOn', midi, velocity, null, 'demo', this.clock.now());
  }

  demoNoteOff(midi: number): void {
    if (!this.heldBy.demo.has(midi)) return;
    this.emitNote('noteOff', midi, 0, null, 'demo', this.clock.now());
  }

  /**
   * Nota riconosciuta dal microfono. `timeMs` è l'istante dell'attacco sull'orologio dell'app:
   * arriva con un piccolo ritardo rispetto al suono, quindi non può essere nel futuro.
   */
  micNoteOn(midi: number, velocity: number, timeMs?: number): void {
    const now = this.clock.now();
    const at = timeMs === undefined || !Number.isFinite(timeMs) ? now : Math.min(timeMs, now);
    // Ribattuta: la nota stava ancora suonando. Per chi ascolta è un rilascio seguito da un attacco.
    if (this.heldBy.mic.has(midi)) this.emitNote('noteOff', midi, 0, null, 'mic', at);
    this.emitNote('noteOn', midi, Math.max(1, Math.min(127, Math.round(velocity))), null, 'mic', at);
  }

  micNoteOff(midi: number): void {
    if (!this.heldBy.mic.has(midi)) return;
    this.emitNote('noteOff', midi, 0, null, 'mic', this.clock.now());
  }

  /** Azzera i tasti abbassati (tutti, o di una sola sorgente) e lo stato del pedale MIDI. */
  clearHeld(source?: NoteSource): void {
    const sources: NoteSource[] = source ? [source] : ['midi', 'demo', 'mic'];
    let dirty = false;
    for (const s of sources) {
      if (this.heldBy[s].size > 0) {
        this.heldBy[s].clear();
        dirty = true;
      }
    }
    if ((!source || source === 'midi') && this.sustain) {
      this.sustain = false;
      dirty = true;
    }
    if (dirty) this.changed();
  }

  /**
   * I messaggi Web MIDI portano un orario sulla stessa base di `performance.now()`.
   * Se l'orario manca o è palesemente su un'altra base, si usa l'orologio dell'app.
   */
  private resolveTime(timeStamp?: number): number {
    const now = this.clock.now();
    if (timeStamp === undefined || !Number.isFinite(timeStamp) || timeStamp <= 0) return now;
    return Math.abs(timeStamp - now) > 1000 ? now : timeStamp;
  }

  private emitNote(
    type: 'noteOn' | 'noteOff',
    midi: number,
    velocity: number,
    channel: number | null,
    source: NoteSource,
    timeMs: number,
  ): void {
    const held = this.heldBy[source];
    if (type === 'noteOn') {
      held.add(midi);
      this.noteOnCount++;
    } else {
      held.delete(midi);
    }
    const event: NoteEvent = { type, midi, velocity, channel, source, timeMs };
    this.lastEvent = event;
    if (type === 'noteOn') this.lastNoteOn = event;
    this.changed();
    for (const l of [...this.noteListeners]) l(event);
  }

  private buildSnapshot(): InputSnapshot {
    const held = [...new Set([...this.heldBy.midi, ...this.heldBy.demo, ...this.heldBy.mic])].sort((a, b) => a - b);
    return {
      held,
      sustainDown: this.sustain,
      lastEvent: this.lastEvent,
      lastNoteOn: this.lastNoteOn,
      noteOnCount: this.noteOnCount,
      ignoredCount: this.ignoredCount,
    };
  }

  private changed(): void {
    this.snapshot = this.buildSnapshot();
    for (const l of [...this.stateListeners]) l();
  }
}
