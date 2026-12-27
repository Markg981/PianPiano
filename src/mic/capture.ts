import { tr } from '../i18n';

/**
 * Interfacce minime sopra la cattura dal microfono del browser. Il resto dell'app dipende solo
 * da queste, così l'ascolto si può simulare nei test (vedi `fake.ts`) senza microfono.
 */

export interface MicDeviceInfo {
  id: string;
  /** Nome dato dal sistema; vuoto finché il permesso non è stato concesso. */
  label: string;
}

/** La parte del contesto audio che serve qui: l'orologio su cui viaggiano anche i suoni dell'app. */
export interface MicContext {
  readonly sampleRate: number;
  readonly currentTime: number;
  readonly state: string;
  /** Ritardo tra un suono messo in coda e la sua uscita dagli altoparlanti, se il browser lo dice. */
  readonly outputLatency?: number;
  readonly baseLatency?: number;
}

export interface MicCapture {
  readonly sampleRate: number;
  readonly deviceId: string | null;
  readonly label: string;
  /** Ritardo stimato tra il suono nella stanza e il suo arrivo qui, in secondi. */
  readonly inputLatency: number;
  /** Campioni (un canale, −1…1) e istante del primo, in secondi dell'orologio audio. */
  onSamples: ((samples: Float32Array, contextTime: number) => void) | null;
  /** Il microfono è stato scollegato o il permesso tolto mentre si ascoltava. */
  onEnded: (() => void) | null;
  stop(): void;
}

export type MicPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

export interface MicProvider {
  /** Il browser può ascoltare il microfono in questo contesto (serve HTTPS o localhost). */
  isSupported(): boolean;
  /** Stato del permesso, quando il browser lo fa sapere senza chiederlo. */
  permission(): Promise<MicPermission>;
  devices(): Promise<MicDeviceInfo[]>;
  /** Chiede il permesso (se serve) e comincia a consegnare campioni. Rifiuta con l'errore del browser. */
  open(context: MicContext, deviceId: string | null): Promise<MicCapture>;
}

/** Campioni per messaggio: circa 12 ms, per non aggiungere ritardo a quello del riconoscimento. */
const BLOCK = 512;

/**
 * Il raccoglitore gira nel filo dell'audio: mette insieme blocchi di campioni e li manda fuori
 * con il loro istante. È scritto qui come testo perché va caricato come modulo a parte.
 */
const WORKLET = `
class PianPianoMic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = ${BLOCK};
    this.buf = new Float32Array(this.size);
    this.n = 0;
    this.t0 = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0 || !input[0]) return true;
    const a = input[0];
    const b = input.length > 1 ? input[1] : null;
    for (let i = 0; i < a.length; i++) {
      if (this.n === 0) this.t0 = currentTime + i / sampleRate;
      this.buf[this.n++] = b ? (a[i] + b[i]) * 0.5 : a[i];
      if (this.n === this.size) {
        this.port.postMessage({ t: this.t0, s: this.buf }, [this.buf.buffer]);
        this.buf = new Float32Array(this.size);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('pianpiano-mic', PianPianoMic);
`;

let workletUrl: string | null = null;
const loaded = new WeakSet<object>();

async function ensureWorklet(ctx: AudioContext): Promise<boolean> {
  if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return false;
  if (loaded.has(ctx)) return true;
  try {
    workletUrl ??= URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(workletUrl);
    loaded.add(ctx);
    return true;
  } catch {
    return false;
  }
}

function mediaDevices(): MediaDevices | null {
  return typeof navigator === 'undefined' ? null : (navigator.mediaDevices ?? null);
}

/** Niente «miglioramenti» pensati per la voce: cancellano proprio le note tenute di uno strumento. */
function constraints(deviceId: string | null): MediaStreamConstraints {
  return {
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    },
    video: false,
  };
}

async function openStream(devices: MediaDevices, deviceId: string | null): Promise<MediaStream> {
  try {
    return await devices.getUserMedia(constraints(deviceId));
  } catch (err) {
    const name = (err as { name?: string } | null)?.name ?? '';
    // Il microfono scelto l'altra volta non c'è più: si usa quello predefinito.
    if (deviceId && (name === 'OverconstrainedError' || name === 'NotFoundError')) return devices.getUserMedia(constraints(null));
    throw err;
  }
}

/** Microfono del browser. L'audio resta nel dispositivo: non viene registrato né inviato. */
export const browserMicProvider: MicProvider = {
  isSupported() {
    return typeof mediaDevices()?.getUserMedia === 'function';
  },

  async permission() {
    try {
      const permissions = typeof navigator === 'undefined' ? undefined : navigator.permissions;
      if (!permissions || typeof permissions.query !== 'function') return 'unknown';
      const status = await permissions.query({ name: 'microphone' as PermissionName });
      return status.state;
    } catch {
      return 'unknown';
    }
  },

  async devices() {
    const devices = mediaDevices();
    if (!devices || typeof devices.enumerateDevices !== 'function') return [];
    try {
      const all = await devices.enumerateDevices();
      return all.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications').map((d) => ({ id: d.deviceId, label: d.label }));
    } catch {
      return [];
    }
  },

  async open(context, deviceId) {
    const devices = mediaDevices();
    if (!devices || typeof devices.getUserMedia !== 'function') throw new Error(tr('Microfono non disponibile in questo browser'));
    const ctx = context as unknown as AudioContext;
    const stream = await openStream(devices, deviceId);
    const track = stream.getAudioTracks()[0];
    if (!track) {
      stream.getTracks().forEach((t) => t.stop());
      throw Object.assign(new Error(tr('Nessun microfono trovato')), { name: 'NotFoundError' });
    }
    const settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
    const reported = (settings as { latency?: number }).latency;

    const source = ctx.createMediaStreamSource(stream);
    // Un'uscita muta verso gli altoparlanti: senza, alcuni browser non fanno lavorare il raccoglitore.
    const sink = ctx.createGain();
    sink.gain.value = 0;
    sink.connect(ctx.destination);

    let stopped = false;
    const capture: MicCapture = {
      sampleRate: ctx.sampleRate,
      deviceId: settings.deviceId ?? deviceId ?? null,
      label: track.label ?? '',
      inputLatency: typeof reported === 'number' && reported > 0 && reported < 0.5 ? reported : 0.02,
      onSamples: null,
      onEnded: null,
      stop() {
        if (stopped) return;
        stopped = true;
        track.onended = null;
        try {
          node.disconnect();
          source.disconnect();
          sink.disconnect();
        } catch {
          /* già scollegati */
        }
        stream.getTracks().forEach((t) => t.stop());
      },
    };

    let node: AudioNode;
    if (await ensureWorklet(ctx)) {
      const worklet = new AudioWorkletNode(ctx, 'pianpiano-mic', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
      worklet.port.onmessage = (e: MessageEvent<{ t: number; s: Float32Array }>) => {
        if (!stopped) capture.onSamples?.(e.data.s, e.data.t);
      };
      node = worklet;
    } else {
      // Browser senza AudioWorklet: il vecchio nodo fa lo stesso lavoro nel filo principale.
      const legacy = ctx.createScriptProcessor(1024, 1, 1);
      legacy.onaudioprocess = (e) => {
        if (!stopped) capture.onSamples?.(new Float32Array(e.inputBuffer.getChannelData(0)), e.playbackTime);
      };
      node = legacy;
    }
    source.connect(node);
    node.connect(sink);

    const ended = () => {
      if (stopped) return;
      capture.stop();
      capture.onEnded?.();
    };
    track.onended = ended;
    // Aprire il microfono può aver richiesto del tempo: se nel frattempo è stato tolto, lo si dice subito.
    if (track.readyState === 'ended') queueMicrotask(ended);
    return capture;
  },
};
