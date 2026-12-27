/**
 * Pianoforte campionato. I suoni vengono dal Salamander Grand Piano V3 di Alexander Holm
 * (licenza CC BY 3.0), preparati da tools/piano-samples.py: una nota ogni terza minore, in due
 * strati di tocco. Le note in mezzo si ottengono leggendo il campione più vicino un po' più
 * veloce o più lento (al massimo un semitono), così il timbro resta naturale.
 */

const FILES = import.meta.glob('../assets/piano/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export type PianoLayer = 'soft' | 'loud';

export interface PianoSample {
  layer: PianoLayer;
  midi: number;
  url: string;
}

export const PIANO_SAMPLES: PianoSample[] = Object.entries(FILES)
  .flatMap(([path, url]) => {
    const m = /(soft|loud)-(\d{3})\.mp3$/.exec(path);
    return m ? [{ layer: m[1] as PianoLayer, midi: Number(m[2]), url }] : [];
  })
  .sort((a, b) => a.midi - b.midi || a.layer.localeCompare(b.layer));

/** Da questa velocity in su si usa lo strato registrato con il tocco deciso. */
export const LAYER_SPLIT = 72;

export function layerFor(velocity: number): PianoLayer {
  return velocity >= LAYER_SPLIT ? 'loud' : 'soft';
}

/** Volume per una velocity MIDI: cresce con dolcezza e non arriva mai a zero. */
export function pianoGain(velocity: number): number {
  const v = Math.min(1, Math.max(0, velocity / 127));
  return 0.1 + 0.9 * Math.pow(v, 1.6);
}

/** Il campione più vicino alla nota tra quelli disponibili; null se dista più di `reach` semitoni. */
export function nearestSample(midi: number, available: readonly number[], reach = 4): number | null {
  let best: number | null = null;
  for (const s of available) {
    if (best === null || Math.abs(s - midi) < Math.abs(best - midi)) best = s;
  }
  return best !== null && Math.abs(best - midi) <= reach ? best : null;
}

/** Di quanto accelerare o rallentare un campione per farne un'altra nota. */
export function playbackRate(midi: number, sampleMidi: number): number {
  return 2 ** ((midi - sampleMidi) / 12);
}

/**
 * Dove comincia davvero il suono, in secondi. I file compressi hanno qualche millisecondo di
 * silenzio in testa: saltarlo fa sentire la nota nell'istante in cui si preme il tasto.
 */
export function onsetSeconds(data: Float32Array, sampleRate: number): number {
  const window = Math.min(data.length, Math.round(sampleRate * 0.25));
  let peak = 0;
  for (let i = 0; i < window; i++) peak = Math.max(peak, Math.abs(data[i]));
  if (peak === 0) return 0;
  const threshold = peak * 0.02;
  for (let i = 0; i < window; i++) {
    if (Math.abs(data[i]) >= threshold) return Math.max(0, i / sampleRate - 0.001);
  }
  return 0;
}

export type PianoStatus = 'idle' | 'loading' | 'ready' | 'error';

interface Loaded {
  buffer: AudioBuffer;
  offset: number;
}

export interface PianoHit {
  buffer: AudioBuffer;
  /** Secondi da saltare all'inizio del campione. */
  offset: number;
  rate: number;
}

const key = (layer: PianoLayer, midi: number) => `${layer}:${midi}`;
const PARALLEL = 4;

/** Carica i campioni che servono e li tiene pronti; finché non ci sono, chi chiama usa il suono sintetico. */
export class PianoBank {
  private loaded = new Map<string, Loaded>();
  private asked = new Set<string>();
  private queue: PianoSample[] = [];
  private running = 0;
  private failures = 0;
  private range = { lowest: 36, highest: 96 };
  private listeners = new Set<() => void>();
  private ctx: BaseAudioContext | null = null;

  constructor(private readonly samples: readonly PianoSample[] = PIANO_SAMPLES) {}

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getStatus = (): PianoStatus => {
    const wanted = this.wanted();
    if (wanted.length === 0 || this.ctx === null) return 'idle';
    if (wanted.every((s) => this.loaded.has(key(s.layer, s.midi)))) return 'ready';
    if (this.running > 0 || this.queue.length > 0) return 'loading';
    return this.failures > 0 ? 'error' : 'idle';
  };

  /** Solo i campioni dentro l'estensione dello strumento: meno memoria e meno attesa. */
  setRange(lowest: number, highest: number): void {
    this.range = { lowest, highest };
    if (this.ctx) this.load(this.ctx);
  }

  private wanted(): PianoSample[] {
    return this.samples.filter((s) => s.midi >= this.range.lowest - 1 && s.midi <= this.range.highest + 1);
  }

  /** Avvia il caricamento di ciò che manca: prima il centro della tastiera, prima il tocco leggero. */
  load(ctx: BaseAudioContext): void {
    this.ctx = ctx;
    const missing = this.wanted()
      .filter((s) => !this.asked.has(key(s.layer, s.midi)))
      .sort((a, b) => (a.layer === b.layer ? Math.abs(a.midi - 60) - Math.abs(b.midi - 60) : a.layer === 'soft' ? -1 : 1));
    if (missing.length === 0) return;
    for (const s of missing) this.asked.add(key(s.layer, s.midi));
    this.queue.push(...missing);
    this.pump();
    this.emit();
  }

  /** Riprova i campioni non arrivati (per esempio dopo un errore di rete). */
  retry(): void {
    this.failures = 0;
    for (const s of this.samples) if (!this.loaded.has(key(s.layer, s.midi))) this.asked.delete(key(s.layer, s.midi));
    if (this.ctx) this.load(this.ctx);
  }

  private pump(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    while (this.running < PARALLEL && this.queue.length > 0) {
      const sample = this.queue.shift()!;
      this.running++;
      void fetch(sample.url)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.arrayBuffer();
        })
        .then((bytes) => ctx.decodeAudioData(bytes))
        .then((buffer) => {
          this.loaded.set(key(sample.layer, sample.midi), { buffer, offset: onsetSeconds(buffer.getChannelData(0), buffer.sampleRate) });
        })
        .catch(() => {
          this.failures++;
        })
        .finally(() => {
          this.running--;
          this.pump();
          this.emit();
        });
    }
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private pickLayer(layer: PianoLayer, midi: number): PianoHit | null {
    const available: number[] = [];
    for (const s of this.samples) if (s.layer === layer && this.loaded.has(key(layer, s.midi))) available.push(s.midi);
    const near = nearestSample(midi, available);
    if (near === null) return null;
    const hit = this.loaded.get(key(layer, near))!;
    return { buffer: hit.buffer, offset: hit.offset, rate: playbackRate(midi, near) };
  }

  /** Il campione per questa nota e questo tocco; null finché non è stato caricato nulla di adatto. */
  pick(midi: number, velocity: number): PianoHit | null {
    const layer = layerFor(velocity);
    return this.pickLayer(layer, midi) ?? this.pickLayer(layer === 'soft' ? 'loud' : 'soft', midi);
  }
}
