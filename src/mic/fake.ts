import type { MicCapture, MicContext, MicDeviceInfo, MicPermission, MicProvider } from './capture';

/**
 * Microfono simulato: stesse interfacce di quello vero, nessun hardware.
 * Serve ai test automatici; non sostituisce la prova con un microfono e uno strumento veri.
 */
export class FakeMicCapture implements MicCapture {
  onSamples: ((samples: Float32Array, contextTime: number) => void) | null = null;
  onEnded: (() => void) | null = null;
  stopped = false;
  /** Campioni consegnati finora: da qui si ricava l'istante di ogni blocco. */
  private delivered = 0;

  constructor(
    readonly sampleRate: number,
    readonly deviceId: string | null,
    readonly label: string,
    readonly inputLatency = 0,
    /** Istante, sull'orologio audio, del primo campione. */
    private readonly startTime = 0,
  ) {}

  /** Consegna dell'audio a blocchi, come fa il browser. `beforeBlock` permette di far avanzare un orologio di prova. */
  feed(audio: Float32Array, block = 512, beforeBlock?: (contextTimeAtEnd: number) => void): void {
    for (let at = 0; at < audio.length && !this.stopped; at += block) {
      const chunk = audio.subarray(at, Math.min(audio.length, at + block));
      const t = this.startTime + this.delivered / this.sampleRate;
      this.delivered += chunk.length;
      beforeBlock?.(this.startTime + this.delivered / this.sampleRate);
      this.onSamples?.(chunk, t);
    }
  }

  /** Il microfono viene scollegato mentre si ascolta. */
  unplug(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.onEnded?.();
  }

  stop(): void {
    this.stopped = true;
  }
}

export class FakeMicProvider implements MicProvider {
  supported = true;
  state: MicPermission = 'prompt';
  /** Errore con cui rifiutare la prossima apertura (per esempio `NotAllowedError`). */
  failWith: string | null = null;
  list: MicDeviceInfo[] = [{ id: 'mic-1', label: 'Microfono di prova' }];
  inputLatency = 0;
  /** Catture aperte, dalla più vecchia alla più recente. */
  readonly captures: FakeMicCapture[] = [];
  opened = 0;

  get last(): FakeMicCapture | null {
    return this.captures[this.captures.length - 1] ?? null;
  }

  isSupported(): boolean {
    return this.supported;
  }

  permission(): Promise<MicPermission> {
    return Promise.resolve(this.state);
  }

  devices(): Promise<MicDeviceInfo[]> {
    return Promise.resolve(this.state === 'granted' ? this.list : this.list.map((d) => ({ id: d.id, label: '' })));
  }

  open(context: MicContext, deviceId: string | null): Promise<MicCapture> {
    this.opened++;
    if (this.failWith) {
      const name = this.failWith;
      if (name === 'NotAllowedError') this.state = 'denied';
      return Promise.reject(Object.assign(new Error(name), { name }));
    }
    this.state = 'granted';
    const device = this.list.find((d) => d.id === deviceId) ?? this.list[0];
    const capture = new FakeMicCapture(context.sampleRate, device?.id ?? null, device?.label ?? '', this.inputLatency, context.currentTime);
    this.captures.push(capture);
    return Promise.resolve(capture);
  }
}
