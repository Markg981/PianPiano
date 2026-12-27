import { velocityAt } from '../music/dynamics';
import type { HandSelection, Score } from '../music/model';
import { handOfStaff } from '../music/timeline';
import { PianoBank, pianoGain, type PianoHit } from './piano';

/**
 * Audio dell'app: anteprima dei brani, suono dei tasti demo e clic del metronomo.
 * Usa solo Web Audio in uscita. Chi ascolta dal microfono (vedi `mic/manager`) viene avvisato
 * di ogni suono prodotto qui, per non scambiarlo per una nota dell'allievo.
 */

/** Un suono che l'app sta per produrre, con i tempi dell'orologio audio. */
export type SynthOutput =
  /** Suono di durata nota (un colpo della base, gli applausi). */
  | { kind: 'sound'; when: number; duration: number }
  /** Suono di cui si conoscono le frequenze (il clic del metronomo): si può «togliere» senza smettere di ascoltare. */
  | { kind: 'tones'; when: number; duration: number; freqs: number[] }
  /** Suono che dura finché non viene fermato (un tasto tenuto, un'anteprima). */
  | { kind: 'hold'; id: string; on: boolean };

export interface PreviewEvent {
  midi: number;
  startSec: number;
  durSec: number;
  /** Forza 1–127; se manca si usa un valore medio. */
  velocity?: number;
}

/** Quanta parte del suo valore dura una nota staccata quando è l'app a suonarla. */
export const STACCATO_LENGTH = 0.4;

/** Eventi sonori di un brano: salta le pause e le note che proseguono una legatura. */
export function previewEvents(score: Score, bpm: number = score.tempoBpm, hands: HandSelection = 'both'): PreviewEvent[] {
  const secPerBeat = 60 / bpm;
  const events: PreviewEvent[] = [];
  for (const note of score.notes) {
    if (note.rest || note.midi === undefined || note.tieStop) continue;
    if (hands !== 'both' && handOfStaff(score, note.staff) !== hands) continue;
    const velocity = velocityAt(score, note.onset);
    events.push({
      midi: note.midi,
      startSec: note.onset * secPerBeat,
      durSec: Math.max(0.05, note.soundingDuration * secPerBeat * (note.staccato ? STACCATO_LENGTH : 1)),
      ...(velocity !== undefined ? { velocity } : {}),
    });
  }
  events.sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  return events;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface Voice {
  sources: AudioScheduledSourceNode[];
  gain: GainNode;
  /** Campione di pianoforte: allo stacco lo smorzatore lo spegne un po' più lentamente. */
  sampled?: boolean;
}

export type SoundKind = 'piano' | 'synth';

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export class Synth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices = new Map<number, Voice>();
  private previewVoices: Voice[] = [];
  private previewTimer: number | null = null;
  private previewToken = 0;
  private sound: SoundKind = 'piano';
  /** Campioni di pianoforte: si caricano dopo il primo gesto; nel frattempo suona il sintetizzatore. */
  readonly piano = new PianoBank();
  /** Riceve ogni suono prodotto dall'app (serve all'ascolto dal microfono). */
  onOutput: ((sound: SynthOutput) => void) | null = null;

  get available(): boolean {
    return audioContextCtor() !== null;
  }

  /** Crea (o riattiva) il contesto audio. Va chiamato da un gesto dell'utente. */
  ensure(): AudioContext | null {
    if (!this.ctx) {
      const Ctor = audioContextCtor();
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
      this.master = this.ctx.createGain();
      // Il limitatore qui sotto alza da solo il volume di circa 4 dB: il master ne tiene conto.
      this.master.gain.value = 0.4;
      // Un limitatore: gli accordi pieni suonati forte non devono gracchiare.
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      this.master.connect(limiter).connect(this.ctx.destination);
      if (this.sound === 'piano') this.piano.load(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** «piano»: pianoforte campionato; «synth»: il suono leggero di prima, che non scarica nulla. */
  setSound(kind: SoundKind): void {
    this.sound = kind;
    if (kind === 'piano' && this.ctx) this.piano.load(this.ctx);
  }

  /** Estensione dello strumento: si caricano solo i campioni che servono. */
  setRange(lowest: number, highest: number): void {
    this.piano.setRange(lowest, highest);
  }

  currentTime(): number | null {
    return this.ctx ? this.ctx.currentTime : null;
  }

  private sampleVoice(ctx: BaseAudioContext, hit: PianoHit, midi: number, velocity: number, when: number, durSec: number | null, out: AudioNode): Voice {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.85 * pianoGain(velocity), when);
    const source = ctx.createBufferSource();
    source.buffer = hit.buffer;
    source.playbackRate.value = hit.rate;
    // Un filo di spazio: i bassi a sinistra e gli acuti a destra, come li sente chi è seduto al piano.
    if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-0.45, Math.min(0.45, (midi - 64) / 70));
      source.connect(gain).connect(pan).connect(out);
    } else {
      source.connect(gain).connect(out);
    }
    source.start(when, hit.offset);
    const voice: Voice = { sources: [source], gain, sampled: true };
    if (durSec !== null) this.release(ctx, voice, when + durSec);
    return voice;
  }

  private makeVoice(ctx: BaseAudioContext, midi: number, velocity: number, when: number, durSec: number | null, out: AudioNode = this.master!): Voice {
    const hit = this.sound === 'piano' ? this.piano.pick(midi, velocity) : null;
    if (hit) return this.sampleVoice(ctx, hit, midi, velocity, when, durSec, out);
    const gain = ctx.createGain();
    const peak = 0.08 + 0.22 * Math.min(1, Math.max(0.1, velocity / 127));
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(peak * 0.45, when + 0.35);
    gain.connect(out);

    const freq = midiToFrequency(midi);
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.value = freq;
    const shine = ctx.createOscillator();
    shine.type = 'sine';
    shine.frequency.value = freq * 2;
    const shineGain = ctx.createGain();
    shineGain.gain.value = 0.25;
    body.connect(gain);
    shine.connect(shineGain).connect(gain);
    body.start(when);
    shine.start(when);

    const voice: Voice = { sources: [body, shine], gain };
    if (durSec !== null) this.release(ctx, voice, when + durSec);
    return voice;
  }

  private release(ctx: BaseAudioContext, voice: Voice, when: number): void {
    const t = Math.max(when, ctx.currentTime);
    try {
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setTargetAtTime(0.0001, t, voice.sampled ? 0.09 : 0.06);
      for (const o of voice.sources) o.stop(t + (voice.sampled ? 0.7 : 0.4));
    } catch {
      /* voce già fermata */
    }
  }

  noteOn(midi: number, velocity = 80): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.noteOff(midi);
    this.voices.set(midi, this.makeVoice(ctx, midi, velocity, ctx.currentTime, null));
    this.onOutput?.({ kind: 'hold', id: `key${midi}`, on: true });
  }

  noteOff(midi: number): void {
    const voice = this.voices.get(midi);
    if (!voice || !this.ctx) return;
    this.voices.delete(midi);
    this.release(this.ctx, voice, this.ctx.currentTime);
    this.onOutput?.({ kind: 'hold', id: `key${midi}`, on: false });
  }

  allOff(): void {
    for (const midi of [...this.voices.keys()]) this.noteOff(midi);
  }

  // ---- base musicale: passa da un'uscita sua, così si ferma tutta insieme ----
  private band: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  /** Suono della base all'istante `when`. `melody` è la voce che canta il tema. */
  backing(sound: 'kick' | 'snare' | 'hat' | 'bass' | 'pad' | 'melody', when: number, midis: number[] = [], durSec = 0.2): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (!this.band) {
      this.band = ctx.createGain();
      this.band.gain.value = 0.8;
      this.band.connect(this.master);
    }
    const out = this.band;
    const t = Math.max(when, ctx.currentTime);
    this.onOutput?.({ kind: 'sound', when: t, duration: sound === 'melody' || sound === 'bass' || sound === 'pad' ? Math.max(0.2, durSec) : 0.25 });
    if (sound === 'melody') {
      for (const m of midis) this.makeVoice(ctx, m, 96, t, durSec, out);
      return;
    }
    const gain = ctx.createGain();
    gain.connect(out);
    const decay = (peak: number, length: number) => {
      gain.gain.setValueAtTime(peak, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    };
    if (sound === 'snare' || sound === 'hat') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = sound === 'hat' ? 'highpass' : 'bandpass';
      filter.frequency.value = sound === 'hat' ? 8000 : 1800;
      src.connect(filter).connect(gain);
      decay(sound === 'hat' ? 0.05 : 0.22, sound === 'hat' ? 0.04 : 0.16);
      src.start(t);
      src.stop(t + 0.2);
      return;
    }
    if (sound === 'kick') {
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(130, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      osc.connect(gain);
      decay(0.5, 0.22);
      osc.start(t);
      osc.stop(t + 0.25);
      return;
    }
    const level = sound === 'bass' ? 0.26 : 0.05;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(level, t + (sound === 'bass' ? 0.015 : 0.12));
    gain.gain.setValueAtTime(level, t + Math.max(0.13, durSec - 0.1));
    gain.gain.linearRampToValueAtTime(0.0001, t + Math.max(0.2, durSec));
    for (const m of midis) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = midiToFrequency(m);
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + Math.max(0.2, durSec) + 0.05);
    }
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate / 4), ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  /**
   * Suona una registrazione «in silenzio», in memoria, con il timbro scelto: serve a scaricarla
   * come file audio. Aspetta i campioni del pianoforte, ma non all'infinito.
   */
  async render(events: PreviewEvent[], sampleRate = 44100): Promise<AudioBuffer | null> {
    if (events.length === 0 || typeof OfflineAudioContext === 'undefined') return null;
    if (!this.ensure()) return null;
    for (let i = 0; this.sound === 'piano' && this.piano.getStatus() === 'loading' && i < 100; i++) await new Promise((r) => setTimeout(r, 100));
    const seconds = Math.max(...events.map((e) => e.startSec + e.durSec)) + 1.5;
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
    const master = ctx.createGain();
    master.gain.value = 0.5;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    master.connect(limiter).connect(ctx.destination);
    for (const e of events) this.makeVoice(ctx, e.midi, e.velocity ?? 80, 0.05 + e.startSec, e.durSec, master);
    return ctx.startRendering();
  }

  /** Fanfara dei traguardi: più stelle, più note che salgono. */
  fanfare(stars = 3): boolean {
    const run = [72, 76, 79, 84].slice(0, Math.max(1, Math.min(3, stars)) + 1);
    const at = run.length * 0.13;
    return this.playNotes([
      ...run.map((midi, i) => ({ midi, startSec: i * 0.13, durSec: 0.2 })),
      ...[72, 76, 79].map((midi) => ({ midi, startSec: at, durSec: 0.8, velocity: 70 })),
    ]);
  }

  /** Applausi: tanti battiti di mani, ognuno un soffio di rumore filtrato. */
  applause(seconds = 3): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const buffer = this.noiseBuffer(ctx);
    const t0 = ctx.currentTime + 0.05;
    this.onOutput?.({ kind: 'sound', when: t0, duration: seconds + 0.2 });
    for (let i = 0; i < Math.round(seconds * 30); i++) {
      const at = Math.random() * seconds;
      // Parte forte e si spegne piano, come una sala vera.
      const swell = Math.min(1, at / 0.25) * Math.max(0, 1 - at / seconds) ** 0.6;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900 + Math.random() * 1700;
      filter.Q.value = 1.1;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime((0.05 + Math.random() * 0.09) * swell + 0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.07 + Math.random() * 0.05);
      src.connect(filter).connect(gain).connect(this.master);
      src.start(t0 + at, Math.random() * 0.1);
      src.stop(t0 + at + 0.15);
    }
  }

  stopBacking(): void {
    if (!this.band || !this.ctx) return;
    const old = this.band;
    this.band = null;
    old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    window.setTimeout(() => old.disconnect(), 300);
  }

  /** Clic del metronomo all'istante `when` (tempo del contesto audio). */
  click(when: number, accent: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = Math.max(when, ctx.currentTime);
    const osc = ctx.createOscillator();
    osc.type = 'square';
    const freq = accent ? 1568 : 1046;
    osc.frequency.value = freq;
    // Un'onda quadra ha solo le armoniche dispari: sono quelle che il microfono deve saper ignorare.
    this.onOutput?.({ kind: 'tones', when: t, duration: 0.07, freqs: [freq, freq * 3, freq * 5] });
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.22 : 0.13, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  /** Riproduce una lista di eventi; `onEnd` arriva a fine ascolto o allo stop. */
  playNotes(events: PreviewEvent[], onEnd?: () => void): boolean {
    this.stopPreview();
    const ctx = this.ensure();
    if (!ctx) return false;
    const token = ++this.previewToken;
    const t0 = ctx.currentTime + 0.08;
    let end = 0;
    for (const e of events) {
      this.previewVoices.push(this.makeVoice(ctx, e.midi, e.velocity ?? 84, t0 + e.startSec, e.durSec));
      end = Math.max(end, e.startSec + e.durSec);
    }
    this.previewEnd = onEnd ?? null;
    this.onOutput?.({ kind: 'hold', id: 'preview', on: true });
    // L'ultima nota finisce un po' prima che l'ascolto venga dichiarato concluso: da lì si può di nuovo sentire chi suona.
    this.previewQuiet = window.setTimeout(() => {
      if (token === this.previewToken) this.onOutput?.({ kind: 'hold', id: 'preview', on: false });
    }, (end + 0.1) * 1000);
    this.previewTimer = window.setTimeout(() => {
      if (token !== this.previewToken) return;
      this.previewTimer = null;
      this.previewVoices = [];
      const cb = this.previewEnd;
      this.previewEnd = null;
      cb?.();
    }, (end + 0.5) * 1000);
    return true;
  }

  private previewEnd: (() => void) | null = null;
  private previewQuiet: number | null = null;

  get previewing(): boolean {
    return this.previewTimer !== null;
  }

  stopPreview(): void {
    this.previewToken++;
    if (this.previewQuiet !== null) {
      window.clearTimeout(this.previewQuiet);
      this.previewQuiet = null;
    }
    if (this.previewTimer !== null) {
      window.clearTimeout(this.previewTimer);
      this.previewTimer = null;
      this.onOutput?.({ kind: 'hold', id: 'preview', on: false });
    }
    if (this.ctx) for (const v of this.previewVoices) this.release(this.ctx, v, this.ctx.currentTime);
    this.previewVoices = [];
    const cb = this.previewEnd;
    this.previewEnd = null;
    cb?.();
  }
}
