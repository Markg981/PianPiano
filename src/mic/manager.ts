import type { SynthOutput } from '../audio/synth';
import { systemClock, type Clock } from '../engine/types';
import type { NoteInputHub } from '../midi/input';
import type { MicCapture, MicContext, MicDeviceInfo, MicProvider } from './capture';
import { MicDetector, type MicHints } from './detector';

/**
 * unsupported: il browser non permette di ascoltare il microfono · off: spento ·
 * requesting: richiesta del permesso in corso · denied: permesso negato ·
 * error: non si riesce ad ascoltare (vedi `problem`) · listening: in ascolto.
 */
export type MicStatus = 'unsupported' | 'off' | 'requesting' | 'denied' | 'error' | 'listening';

/**
 * no-device: nessun microfono · busy: il microfono è usato da un altro programma ·
 * lost: scollegato mentre si ascoltava · no-audio: il browser non ha un'uscita audio · other: altro.
 */
export type MicProblem = 'no-device' | 'busy' | 'lost' | 'no-audio' | 'other';

export interface MicState {
  status: MicStatus;
  /** Le note suonate arrivano all'app dal microfono. */
  listening: boolean;
  /** Il microfono è aperto ma l'audio del browser aspetta ancora un tocco o un tasto per partire. */
  waiting: boolean;
  deviceId: string | null;
  /** Nome dato dal sistema al microfono in uso. */
  deviceLabel: string | null;
  devices: MicDeviceInfo[];
  problem: MicProblem | null;
  errorMessage: string | null;
}

export type MicConnectionEvent = 'disconnected' | 'reconnected';

export interface MicOptions {
  /** 0 = solo note decise · 1 = anche note molto leggere. */
  sensitivity: number;
  /** L'app si ascolta in cuffia: il microfono non sente i suoni dell'app e non c'è nulla da scartare. */
  headphones: boolean;
  /** Estensione dello strumento. */
  lowest: number;
  highest: number;
  /** Microfono da usare (null: quello predefinito). */
  deviceId: string | null;
  /** Accordatura dello strumento da cui partire (centesimi), di solito quella imparata l'ultima volta. */
  tuningCents: number;
}

/** Coda di un suono dell'app dopo la sua fine nominale (rilascio del tasto, risonanza della stanza). */
const TAIL_S = 0.45;
/** Margine prima dell'inizio previsto: i ritardi dichiarati dal browser sono stime. */
const LEAD_S = 0.06;
/** Un suono tenuto non zittisce il microfono oltre questo tempo, qualunque cosa succeda. */
const HOLD_MAX_MS = 60_000;
/** Ogni quanto si rinnova il silenzio mentre un suono dell'app è tenuto. */
const HOLD_STEP_S = 0.25;
/** Quanto può scivolare, a ogni blocco, la corrispondenza tra orologio audio e orologio dell'app (ms). */
const CLOCK_DRIFT_MS = 0.01;
/** Un salto così nell'orologio audio (secondi) vuol dire che un pezzo di suono è andato perso. */
const GAP_S = 0.1;
/** L'accordatura imparata viene comunicata quando si è spostata almeno di tanto (centesimi). */
const TUNING_STEP = 3;

/**
 * Ascolto dal microfono: apre il microfono, passa i campioni al riconoscitore e consegna le note
 * allo stesso ingresso usato dalla tastiera MIDI. Sa quando l'app sta suonando (anteprime, tasti
 * a schermo, metronomo) e scarta quei suoni.
 */
export class MicManager {
  private capture: MicCapture | null = null;
  private detector: MicDetector | null = null;
  private ctx: MicContext | null = null;
  private options: MicOptions = { sensitivity: 0.5, headphones: false, lowest: 21, highest: 108, deviceId: null, tuningCents: 0 };
  private hints: MicHints | null = null;
  private state: MicState;
  private token = 0;
  private lost = false;

  /** Primo campione dell'ultimo blocco e suo istante sull'orologio audio. */
  private blockSample = 0;
  private blockTime = 0;
  private received = 0;
  /** Orologio dell'app (ms) meno orologio audio (ms): il minimo visto, cioè senza i ritardi di consegna. */
  private offset = Number.POSITIVE_INFINITY;

  /** Suoni dell'app tenuti in questo momento, con la scadenza di sicurezza. */
  private readonly holds = new Map<string, number>();
  private mutedUntil = -1;
  private tuningTold = 0;

  private readonly listeners = new Set<() => void>();
  private readonly connectionListeners = new Set<(e: MicConnectionEvent) => void>();
  private readonly tuningListeners = new Set<(cents: number) => void>();

  constructor(
    private readonly provider: MicProvider,
    private readonly hub: NoteInputHub,
    /** Contesto audio dell'app: è lo stesso da cui escono i suoni, così i tempi sono confrontabili. */
    private readonly context: () => MicContext | null,
    private readonly clock: Clock = systemClock,
  ) {
    this.state = {
      status: provider.isSupported() ? 'off' : 'unsupported',
      listening: false,
      waiting: false,
      deviceId: null,
      deviceLabel: null,
      devices: [],
      problem: null,
      errorMessage: null,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): MicState => this.state;

  /** Avvisa quando il microfono si scollega durante l'ascolto o torna disponibile. */
  onConnectionChange(listener: (e: MicConnectionEvent) => void): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  /** Avvisa quando l'accordatura dello strumento, imparata ascoltando, è cambiata in modo apprezzabile. */
  onTuning(listener: (cents: number) => void): () => void {
    this.tuningListeners.add(listener);
    return () => this.tuningListeners.delete(listener);
  }

  /** Livello del suono in ingresso (0–1) nell'ultimo blocco: per la prova del microfono. */
  get level(): number {
    return this.detector?.level ?? 0;
  }

  /** Accordatura in uso (centesimi rispetto a La = 440 Hz). */
  get tuning(): number {
    return this.detector?.tuning ?? this.options.tuningCents;
  }

  /** Impostazioni di ascolto. Cambiare microfono mentre si ascolta riapre l'ascolto su quello nuovo. */
  configure(patch: Partial<MicOptions>): void {
    const before = this.options;
    this.options = { ...before, ...patch };
    const det = this.detector;
    if (det) {
      if (this.options.sensitivity !== before.sensitivity) det.setSensitivity(this.options.sensitivity);
      if (this.options.lowest !== before.lowest || this.options.highest !== before.highest) det.setRange(this.options.lowest, this.options.highest);
    }
    if (this.options.headphones && !before.headphones) this.holds.clear();
    if (this.options.deviceId !== before.deviceId && this.capture && this.capture.deviceId !== this.options.deviceId) {
      this.close();
      void this.start();
    }
  }

  /** Dimentica l'accordatura imparata e riparte da quella normale. */
  resetTuning(): void {
    this.options = { ...this.options, tuningCents: 0 };
    this.detector?.setTuning(0);
    this.tuningTold = 0;
    for (const l of [...this.tuningListeners]) l(0);
  }

  /** Apre il microfono. La prima volta il browser chiede il permesso: va chiamato da un gesto dell'utente. */
  async start(): Promise<MicState> {
    if (!this.provider.isSupported()) {
      this.set({ status: 'unsupported', listening: false });
      return this.state;
    }
    if (this.state.status === 'requesting' || this.capture) return this.state;
    const token = ++this.token;
    this.set({ status: 'requesting', problem: null, errorMessage: null });
    const ctx = this.context();
    if (!ctx) {
      this.set({ status: 'error', problem: 'no-audio', listening: false });
      return this.state;
    }
    try {
      const capture = await this.provider.open(ctx, this.options.deviceId);
      if (token !== this.token) {
        // Nel frattempo l'ascolto è stato spento: questo microfono non serve più.
        capture.stop();
        return this.state;
      }
      this.attach(ctx, capture);
    } catch (err) {
      if (token !== this.token) return this.state;
      const name = (err as { name?: string } | null)?.name ?? '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        this.set({ status: 'denied', listening: false });
      } else {
        const problem: MicProblem =
          name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError'
            ? 'no-device'
            : name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError'
              ? 'busy'
              : 'other';
        this.set({ status: 'error', problem, listening: false, errorMessage: problem === 'other' ? ((err as Error | null)?.message ?? null) : null });
      }
    }
    void this.refreshDevices();
    return this.state;
  }

  /** Spegne l'ascolto e libera il microfono. */
  stop(): void {
    this.close();
    this.lost = false;
    this.set({ status: this.provider.isSupported() ? 'off' : 'unsupported', listening: false, waiting: false, problem: null, errorMessage: null });
  }

  /** Aggiorna l'elenco dei microfoni (i nomi compaiono solo dopo aver concesso il permesso). */
  async refreshDevices(): Promise<void> {
    const devices = await this.provider.devices();
    const same = devices.length === this.state.devices.length && devices.every((d, i) => d.id === this.state.devices[i].id && d.label === this.state.devices[i].label);
    if (!same) this.set({ devices });
  }

  /** Note che l'app si aspetta adesso (null: nessuna indicazione). */
  setExpected(hints: MicHints | null): void {
    this.hints = hints;
    this.detector?.setExpected(hints);
  }

  /** Un suono prodotto dall'app: quello che il microfono sente in quel momento non è dell'allievo. */
  appSound(sound: SynthOutput): void {
    if (this.options.headphones) return;
    if (sound.kind === 'hold') {
      if (sound.on) this.holdMute(sound.id);
      else this.releaseMute(sound.id);
      return;
    }
    const det = this.detector;
    if (!det) return;
    const delay = this.roundTrip();
    if (sound.kind === 'tones') {
      det.maskTones(this.sampleAt(sound.when + delay - LEAD_S), this.sampleAt(sound.when + sound.duration + delay + 0.12), sound.freqs);
    } else {
      det.mute(this.sampleAt(sound.when + delay - LEAD_S), this.sampleAt(sound.when + sound.duration + delay + TAIL_S));
    }
  }

  /** Da qui a `releaseMute` l'app produce un suono di durata non prevedibile (una voce che parla, un tasto tenuto). */
  holdMute(key: string, maxMs: number = HOLD_MAX_MS): void {
    if (this.options.headphones) return;
    this.holds.set(key, this.clock.now() + maxMs);
  }

  releaseMute(key: string): void {
    if (!this.holds.delete(key)) return;
    const det = this.detector;
    if (!det || this.holds.size > 0) return;
    // Il suono si sta spegnendo: ancora un momento, poi si torna ad ascoltare.
    this.mutedUntil = det.position + Math.round(det.sampleRate * (TAIL_S + this.roundTrip()));
    det.mute(det.position, this.mutedUntil);
  }

  dispose(): void {
    this.close();
    this.listeners.clear();
    this.connectionListeners.clear();
    this.tuningListeners.clear();
  }

  // ---- interni -----------------------------------------------------------

  private attach(ctx: MicContext, capture: MicCapture): void {
    this.ctx = ctx;
    this.capture = capture;
    const { lowest, highest, sensitivity, tuningCents } = this.options;
    this.detector = new MicDetector({ sampleRate: capture.sampleRate, lowest, highest, sensitivity, tuningCents });
    this.detector.setExpected(this.hints);
    this.tuningTold = tuningCents;
    this.blockSample = 0;
    this.blockTime = ctx.currentTime;
    this.received = 0;
    this.offset = Number.POSITIVE_INFINITY;
    this.mutedUntil = -1;
    capture.onSamples = (samples, time) => this.handleSamples(samples, time);
    capture.onEnded = () => this.handleLost();
    const back = this.lost;
    this.lost = false;
    this.set({
      status: 'listening',
      listening: true,
      waiting: ctx.state !== 'running',
      deviceId: capture.deviceId,
      deviceLabel: capture.label || null,
      problem: null,
      errorMessage: null,
    });
    if (back) this.emitConnection('reconnected');
  }

  private close(): void {
    this.token++;
    const capture = this.capture;
    this.capture = null;
    this.detector = null;
    this.ctx = null;
    if (capture) {
      capture.onSamples = null;
      capture.onEnded = null;
      capture.stop();
    }
    this.holds.clear();
    // Microfono spento: nessuna nota può essere ancora «tenuta».
    this.hub.clearHeld('mic');
  }

  private handleLost(): void {
    if (!this.capture) return;
    this.close();
    this.lost = true;
    this.set({ status: 'error', problem: 'lost', listening: false, waiting: false });
    this.emitConnection('disconnected');
    void this.refreshDevices();
  }

  private handleSamples(samples: Float32Array, time: number): void {
    const det = this.detector;
    if (!det || samples.length === 0) return;
    const rate = det.sampleRate;
    const now = this.clock.now();
    if (this.state.waiting) this.set({ waiting: false });

    // Un buco nell'audio (computer sovraccarico, scheda rimasta ferma): ciò che suonava prima non conta più.
    if (this.received > 0 && Math.abs(time - (this.blockTime + (det.position - this.blockSample) / rate)) > GAP_S) {
      det.reset();
      this.hub.clearHeld('mic');
      this.offset = Number.POSITIVE_INFINITY;
      this.mutedUntil = -1;
    }
    this.blockSample = det.position;
    this.blockTime = time;
    this.received++;
    // I blocchi arrivano con ritardi variabili: quello arrivato più in fretta dice la corrispondenza vera.
    this.offset = Math.min(this.offset + CLOCK_DRIFT_MS, now - (time + samples.length / rate) * 1000);

    if (this.holds.size > 0) {
      for (const [key, until] of this.holds) if (until < now) this.holds.delete(key);
      if (this.holds.size > 0 && this.mutedUntil < this.blockSample + samples.length + rate * HOLD_STEP_S) {
        this.mutedUntil = this.blockSample + samples.length + Math.round(rate * HOLD_STEP_S * 2);
        det.mute(this.blockSample, this.mutedUntil);
      }
    }

    const latencyMs = (this.capture?.inputLatency ?? 0) * 1000;
    for (const e of det.push(samples)) {
      if (e.type === 'noteOn') {
        const at = this.offset + (this.blockTime + (e.sample - this.blockSample) / rate) * 1000 - latencyMs;
        this.hub.micNoteOn(e.midi, e.velocity, at);
      } else {
        this.hub.micNoteOff(e.midi);
      }
    }

    const tuning = det.tuning;
    if (Math.abs(tuning - this.tuningTold) >= TUNING_STEP) {
      this.tuningTold = Math.round(tuning);
      for (const l of [...this.tuningListeners]) l(this.tuningTold);
    }
  }

  /** Campione del microfono che corrisponde a un istante dell'orologio audio (anche futuro). */
  private sampleAt(contextTime: number): number {
    const rate = this.detector?.sampleRate ?? 44100;
    return Math.round(this.blockSample + (contextTime - this.blockTime) * rate);
  }

  /** Tempo tra un suono messo in coda dall'app e il suo ritorno dal microfono, in secondi. */
  private roundTrip(): number {
    const out = this.ctx?.outputLatency || this.ctx?.baseLatency || 0.03;
    return Math.max(0, Math.min(0.3, out)) + (this.capture?.inputLatency ?? 0.02);
  }

  private emitConnection(e: MicConnectionEvent): void {
    for (const l of [...this.connectionListeners]) l(e);
  }

  private set(patch: Partial<MicState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) l();
  }
}
