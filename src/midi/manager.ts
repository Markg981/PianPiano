import type { MidiAccessLike, MidiAccessProvider, MidiInputLike } from './access';
import type { NoteInputHub } from './input';
import { tr } from '../i18n';

/**
 * unsupported: il browser non espone Web MIDI · idle: permesso non ancora chiesto ·
 * requesting: richiesta in corso · denied: permesso negato · error: richiesta fallita ·
 * ready: accesso ottenuto (le porte possono comunque essere zero).
 */
export type MidiStatus = 'unsupported' | 'idle' | 'requesting' | 'denied' | 'error' | 'ready';

export interface MidiPortInfo {
  id: string;
  /** Nome esposto dal sistema. Non dimostra quale modello sia collegato. */
  name: string;
  manufacturer: string;
}

export interface MidiState {
  status: MidiStatus;
  ports: MidiPortInfo[];
  /** Porta scelta (resta memorizzata anche se si scollega, per riagganciarla). */
  selectedId: string | null;
  selectedName: string | null;
  /** La porta scelta è collegata e in ascolto. */
  connected: boolean;
  errorMessage: string | null;
}

export type MidiConnectionEvent = 'disconnected' | 'reconnected';

export interface MidiPreference {
  id?: string | null;
  name?: string | null;
}

function portName(p: MidiInputLike): string {
  return p.name && p.name.trim() ? p.name : tr('Porta MIDI senza nome');
}

export class MidiManager {
  private access: MidiAccessLike | null = null;
  private attached: MidiInputLike | null = null;
  private wanted: { id: string; name: string } | null = null;
  private preference: MidiPreference | null;
  private state: MidiState;
  private readonly listeners = new Set<() => void>();
  private readonly connectionListeners = new Set<(e: MidiConnectionEvent) => void>();

  constructor(
    private readonly provider: MidiAccessProvider,
    private readonly hub: NoteInputHub,
    preference: MidiPreference | null = null,
  ) {
    this.preference = preference;
    this.state = {
      status: provider.isSupported() ? 'idle' : 'unsupported',
      ports: [],
      selectedId: null,
      selectedName: null,
      connected: false,
      errorMessage: null,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): MidiState => this.state;

  /** Avvisa quando la porta scelta si scollega o torna disponibile. */
  onConnectionChange(listener: (e: MidiConnectionEvent) => void): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  /** Porta da preferire alla prossima connessione (per esempio quella usata l'ultima volta). */
  setPreference(preference: MidiPreference | null): void {
    this.preference = preference;
  }

  /** Chiede al browser l'accesso alle porte MIDI. Va chiamato da un gesto dell'utente. */
  async connect(): Promise<MidiState> {
    if (!this.provider.isSupported()) {
      this.set({ status: 'unsupported' });
      return this.state;
    }
    if (this.state.status === 'requesting') return this.state;
    this.set({ status: 'requesting', errorMessage: null });
    try {
      const access = await this.provider.request();
      this.access = access;
      access.onstatechange = () => this.refresh();
      this.set({ status: 'ready' });
      this.refresh();
    } catch (err) {
      const name = (err as { name?: string } | null)?.name ?? '';
      const denied = name === 'SecurityError' || name === 'NotAllowedError';
      this.set({
        status: denied ? 'denied' : 'error',
        errorMessage: denied ? null : ((err as Error | null)?.message ?? tr('Errore sconosciuto')),
      });
    }
    return this.state;
  }

  /** Sceglie la porta da ascoltare (null = nessuna). */
  select(id: string | null): void {
    if (id === null) {
      this.detach();
      this.wanted = null;
      this.hub.clearHeld('midi');
      this.set({ selectedId: null, selectedName: null, connected: false });
      return;
    }
    const port = this.connectedPorts().find((p) => p.id === id);
    if (!port) return;
    this.wanted = { id: port.id, name: portName(port) };
    this.attach(port);
    this.set({ selectedId: port.id, selectedName: portName(port), connected: true });
  }

  dispose(): void {
    this.detach();
    if (this.access) this.access.onstatechange = null;
    this.access = null;
    this.listeners.clear();
    this.connectionListeners.clear();
  }

  private connectedPorts(): MidiInputLike[] {
    const out: MidiInputLike[] = [];
    this.access?.inputs.forEach((p) => {
      if (p.state === 'connected') out.push(p);
    });
    return out;
  }

  private refresh(): void {
    const ports = this.connectedPorts();
    const infos: MidiPortInfo[] = ports.map((p) => ({
      id: p.id,
      name: portName(p),
      manufacturer: p.manufacturer ?? '',
    }));

    if (this.wanted) {
      const wanted = this.wanted;
      // Stessa porta: per identificativo; in mancanza, per nome (l'id può cambiare al ricollegamento).
      const match = ports.find((p) => p.id === wanted.id) ?? ports.find((p) => portName(p) === wanted.name);
      if (match) {
        const wasConnected = this.state.connected;
        this.wanted = { id: match.id, name: portName(match) };
        if (this.attached !== match) this.attach(match);
        this.set({ ports: infos, selectedId: match.id, selectedName: portName(match), connected: true });
        if (!wasConnected) this.emitConnection('reconnected');
      } else {
        const wasConnected = this.state.connected;
        this.detach();
        // Tastiera scollegata: nessun tasto può essere ancora abbassato.
        this.hub.clearHeld('midi');
        this.set({ ports: infos, connected: false });
        if (wasConnected) this.emitConnection('disconnected');
      }
      return;
    }

    this.set({ ports: infos });
    // Nessuna scelta fatta: si aggancia la porta preferita, oppure l'unica presente.
    const pref = this.preference;
    const preferred =
      (pref?.id ? ports.find((p) => p.id === pref.id) : undefined) ??
      (pref?.name ? ports.find((p) => portName(p) === pref.name) : undefined);
    if (preferred) this.select(preferred.id);
    else if (ports.length === 1) this.select(ports[0].id);
  }

  private attach(port: MidiInputLike): void {
    this.detach();
    this.attached = port;
    port.onmidimessage = (event) => {
      this.hub.handleMidiData(event.data, event.timeStamp);
    };
  }

  private detach(): void {
    if (this.attached) this.attached.onmidimessage = null;
    this.attached = null;
  }

  private emitConnection(e: MidiConnectionEvent): void {
    for (const l of [...this.connectionListeners]) l(e);
  }

  private set(patch: Partial<MidiState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) l();
  }
}
