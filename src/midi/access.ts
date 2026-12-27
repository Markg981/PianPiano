import { tr } from '../i18n';
/**
 * Interfacce minime sopra Web MIDI. Il resto dell'app dipende solo da queste,
 * così l'ingresso MIDI si può simulare nei test (vedi `fake.ts`).
 */
export interface MidiMessageEventLike {
  data: ArrayLike<number> | null;
  timeStamp?: number;
}

export interface MidiInputLike {
  readonly id: string;
  readonly name: string | null;
  readonly manufacturer: string | null;
  readonly state: 'connected' | 'disconnected';
  onmidimessage: ((event: MidiMessageEventLike) => void) | null;
}

export interface MidiAccessLike {
  readonly inputs: { forEach(callback: (input: MidiInputLike) => void): void };
  onstatechange: ((event: unknown) => void) | null;
}

export interface MidiAccessProvider {
  /** Il browser espone Web MIDI in questo contesto (serve HTTPS o localhost). */
  isSupported(): boolean;
  /** Chiede il permesso. Rifiuta con SecurityError / NotAllowedError se negato. */
  request(): Promise<MidiAccessLike>;
}

/** Solo la parte di `navigator` che serve qui, vista attraverso le interfacce minime. */
interface NavigatorWithMidi {
  requestMIDIAccess?: (options?: { sysex?: boolean }) => Promise<MidiAccessLike>;
}

function midiNavigator(): NavigatorWithMidi | null {
  return typeof navigator === 'undefined' ? null : (navigator as unknown as NavigatorWithMidi);
}

/** Web MIDI del browser. Non si chiedono i messaggi SysEx: all'app bastano note e pedale. */
export const browserMidiProvider: MidiAccessProvider = {
  isSupported() {
    return typeof midiNavigator()?.requestMIDIAccess === 'function';
  },
  request() {
    const nav = midiNavigator();
    if (!nav?.requestMIDIAccess) return Promise.reject(new Error(tr('Web MIDI non disponibile')));
    return nav.requestMIDIAccess({ sysex: false });
  },
};
