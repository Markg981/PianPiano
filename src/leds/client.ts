import type { LedPixel } from './frame';
import { tr } from '../i18n';

/** Collegamento al Raspberry: tiene solo l'ultimo stato della striscia e si ricollega da solo. */

export type LedStatus = 'off' | 'connecting' | 'connected' | 'error';
export interface LedState {
  status: LedStatus;
  message: string | null;
  /** Ultimo stato richiesto: è quello che mostra l'anteprima nell'app. */
  frame: LedPixel[];
}

type SocketLike = Pick<WebSocket, 'send' | 'close' | 'readyState'> & {
  onopen: ((e: Event) => void) | null;
  onclose: ((e: CloseEvent) => void) | null;
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: Event) => void) | null;
};

const HEARTBEAT_MS = 2000;
const CONNECT_TIMEOUT_MS = 6000;
const RETRY_MS = [1000, 2000, 4000, 8000];
/** Spegnimento breve che rende visibile una nota ripetuta. */
const REPEAT_GAP_MS = 90;

export class LedClient {
  private state: LedState = { status: 'off', message: null, frame: [] };
  private listeners = new Set<() => void>();
  private socket: SocketLike | null = null;
  private url: string | null = null;
  private attempts = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private gap: ReturnType<typeof setTimeout> | null = null;
  private ledCount = 144;
  /** Codice condiviso con il Raspberry; vuoto se il servizio non ne chiede. */
  private code = '';
  /** Il Raspberry ha rifiutato il codice o la pagina: inutile riprovare da soli. */
  private refused = false;

  constructor(private readonly open: (url: string) => SocketLike = (url) => new WebSocket(url)) {}

  getState = (): LedState => this.state;
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** Con url null si scollega e spegne la striscia. */
  configure(url: string | null, ledCount: number, code = ''): void {
    const changed = url !== this.url || code !== this.code;
    this.code = code;
    const resized = ledCount !== this.ledCount;
    this.ledCount = ledCount;
    if (!changed) {
      if (resized) this.sendConfig();
      return;
    }
    this.teardown();
    this.url = url;
    this.attempts = 0;
    if (url) this.connect();
    else this.set({ status: 'off', message: null, frame: [] });
  }

  reconnect(): void {
    const url = this.url;
    if (!url) return;
    this.teardown();
    this.attempts = 0;
    this.connect();
  }

  /** `repeated`: LED già accesi che indicano una nota nuova uguale alla precedente. */
  show(frame: LedPixel[], repeated: number[] = []): void {
    if (this.gap) clearTimeout(this.gap);
    this.gap = null;
    if (repeated.length === 0) return this.push(frame);
    this.push(frame.filter(([i]) => !repeated.includes(i)));
    this.gap = setTimeout(() => {
      this.gap = null;
      this.push(frame);
    }, REPEAT_GAP_MS);
  }

  clear(): void {
    this.show([]);
  }

  private push(frame: LedPixel[]): void {
    if (JSON.stringify(frame) === JSON.stringify(this.state.frame)) return;
    this.set({ frame });
    this.sendFrame();
  }

  private sendFrame(): void {
    this.send({ type: 'frame', leds: this.state.frame });
  }

  private sendConfig(): void {
    this.send(this.code ? { type: 'config', count: this.ledCount, code: this.code } : { type: 'config', count: this.ledCount });
  }

  private send(message: object): void {
    if (this.socket && this.state.status === 'connected') this.socket.send(JSON.stringify(message));
  }

  private connect(): void {
    if (!this.url) return;
    this.refused = false;
    this.set({ status: 'connecting', message: null });
    let socket: SocketLike;
    try {
      socket = this.open(this.url);
    } catch {
      this.set({ status: 'error', message: tr('Indirizzo non valido o bloccato dal browser.') });
      return;
    }
    this.socket = socket;
    this.timeout = setTimeout(() => this.lost(socket), CONNECT_TIMEOUT_MS);
    socket.onopen = () => {
      if (socket !== this.socket) return;
      if (this.timeout) clearTimeout(this.timeout);
      this.attempts = 0;
      this.set({ status: 'connected', message: null });
      this.sendConfig();
      this.sendFrame();
      this.beat = setInterval(() => this.send({ type: 'ping' }), HEARTBEAT_MS);
    };
    socket.onmessage = (e) => {
      if (socket !== this.socket) return;
      try {
        const m = JSON.parse(String(e.data)) as { type?: string; message?: string; reason?: string };
        if (m.type !== 'error') return;
        if (m.reason === 'code' || m.reason === 'origin') {
          // Il servizio sta per chiudere: si resta fermi finché non cambiano le impostazioni.
          this.refused = true;
          this.detach();
          this.set({
            status: 'error',
            message:
              m.reason === 'code'
                ? tr('Il Raspberry non accetta il codice: controlla che sia quello mostrato alla fine dell’installazione.')
                : tr('Il Raspberry non accetta questa pagina. Autorizzala rifacendo l’installazione sul Raspberry con: sudo bash install.sh {0}', typeof location === 'undefined' ? '' : location.origin),
          });
          return;
        }
        this.set({ message: tr('Il Raspberry segnala: {0}', String(m.message).slice(0, 160)) });
      } catch {
        // Messaggio non riconosciuto: si ignora.
      }
    };
    socket.onclose = () => this.lost(socket);
    socket.onerror = () => this.lost(socket);
  }

  private lost(socket: SocketLike): void {
    if (socket !== this.socket || this.refused) return;
    this.detach();
    this.set({ status: 'error', message: tr('Il Raspberry non risponde: controlla che sia acceso e sulla stessa rete. Riprovo da solo.') });
    const wait = RETRY_MS[Math.min(this.attempts++, RETRY_MS.length - 1)];
    this.retry = setTimeout(() => this.connect(), wait);
  }

  private detach(): void {
    if (this.timeout) clearTimeout(this.timeout);
    if (this.beat) clearInterval(this.beat);
    this.timeout = this.beat = null;
    const s = this.socket;
    this.socket = null;
    if (s) {
      s.onopen = s.onclose = s.onmessage = s.onerror = null;
      try {
        s.close();
      } catch {
        // Già chiuso.
      }
    }
  }

  private teardown(): void {
    this.send({ type: 'frame', leds: [] });
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.detach();
  }

  private set(patch: Partial<LedState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }
}
