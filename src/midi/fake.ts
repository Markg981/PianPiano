import type { MidiAccessLike, MidiAccessProvider, MidiInputLike, MidiMessageEventLike } from './access';
import { midiBytes } from './messages';

/**
 * Ingresso MIDI simulato: stesse interfacce di Web MIDI, nessun hardware.
 * Serve ai test automatici; non sostituisce la prova sulla tastiera vera.
 */
export class FakeMidiInput implements MidiInputLike {
  state: 'connected' | 'disconnected' = 'connected';
  onmidimessage: ((event: MidiMessageEventLike) => void) | null = null;

  constructor(
    readonly id: string,
    readonly name: string | null,
    readonly manufacturer: string | null = null,
  ) {}

  send(bytes: number[], timeStamp?: number): void {
    this.onmidimessage?.({ data: Uint8Array.from(bytes), timeStamp });
  }

  noteOn(midi: number, velocity = 80, channel = 1, timeStamp?: number): void {
    this.send(midiBytes.noteOn(midi, velocity, channel), timeStamp);
  }

  noteOff(midi: number, channel = 1, timeStamp?: number): void {
    this.send(midiBytes.noteOff(midi, channel), timeStamp);
  }

  /** Note Off espresso come Note On con velocity 0. */
  noteOnZero(midi: number, channel = 1, timeStamp?: number): void {
    this.send([0x90 | (channel - 1), midi, 0], timeStamp);
  }

  sustain(down: boolean, channel = 1): void {
    this.send(midiBytes.sustain(down, channel));
  }
}

export class FakeMidiAccess implements MidiAccessLike {
  private readonly ports: FakeMidiInput[] = [];
  onstatechange: ((event: unknown) => void) | null = null;

  readonly inputs = {
    forEach: (callback: (input: MidiInputLike) => void): void => {
      for (const p of this.ports) callback(p);
    },
  };

  addInput(id: string, name: string | null, manufacturer: string | null = null): FakeMidiInput {
    const existing = this.ports.find((p) => p.id === id);
    if (existing) {
      existing.state = 'connected';
      this.onstatechange?.({ port: existing });
      return existing;
    }
    const port = new FakeMidiInput(id, name, manufacturer);
    this.ports.push(port);
    this.onstatechange?.({ port });
    return port;
  }

  /** Scollega: la porta passa a "disconnected" e non consegna più messaggi. */
  removeInput(id: string): void {
    const port = this.ports.find((p) => p.id === id);
    if (!port) return;
    port.state = 'disconnected';
    this.onstatechange?.({ port });
  }
}

export class FakeMidiProvider implements MidiAccessProvider {
  readonly access = new FakeMidiAccess();
  requests = 0;

  constructor(private readonly behaviour: 'ok' | 'unsupported' | 'denied' | 'error' = 'ok') {}

  isSupported(): boolean {
    return this.behaviour !== 'unsupported';
  }

  request(): Promise<MidiAccessLike> {
    this.requests++;
    if (this.behaviour === 'denied') {
      const err = new Error('Permission denied');
      err.name = 'NotAllowedError';
      return Promise.reject(err);
    }
    if (this.behaviour === 'error') return Promise.reject(new Error('Dispositivo MIDI non inizializzato'));
    return Promise.resolve(this.access);
  }
}

/** Tastiera simulata con un'estensione data: preme i tasti per posizione, come farebbe una persona. */
export class SimulatedKeyboard {
  constructor(
    readonly input: FakeMidiInput,
    readonly lowest: number,
    readonly highest: number,
    readonly channel = 1,
  ) {}

  get keys(): number {
    return this.highest - this.lowest + 1;
  }

  /** Preme e rilascia un tasto. I tasti che lo strumento non ha non producono nulla. */
  tap(midi: number, velocity = 80): boolean {
    if (midi < this.lowest || midi > this.highest) return false;
    this.input.noteOn(midi, velocity, this.channel);
    this.input.noteOff(midi, this.channel);
    return true;
  }

  tapLowest(): void {
    this.tap(this.lowest);
  }

  tapHighest(): void {
    this.tap(this.highest);
  }
}
