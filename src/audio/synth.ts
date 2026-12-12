import type { HandSelection, Score } from '../music/model';
import { handOfStaff } from '../music/timeline';

/**
 * Audio dell'app: anteprima dei brani, suono dei tasti demo e clic del metronomo.
 * Usa solo Web Audio in uscita; non c'è alcun riconoscimento da microfono.
 */

export interface PreviewEvent {
  midi: number;
  startSec: number;
  durSec: number;
}

/** Eventi sonori di un brano: salta le pause e le note che proseguono una legatura. */
export function previewEvents(score: Score, bpm: number = score.tempoBpm, hands: HandSelection = 'both'): PreviewEvent[] {
  const secPerBeat = 60 / bpm;
  const events: PreviewEvent[] = [];
  for (const note of score.notes) {
    if (note.rest || note.midi === undefined || note.tieStop) continue;
    if (hands !== 'both' && handOfStaff(score, note.staff) !== hands) continue;
    events.push({
      midi: note.midi,
      startSec: note.onset * secPerBeat,
      durSec: Math.max(0.05, note.soundingDuration * secPerBeat),
    });
  }
  events.sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  return events;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface Voice {
  oscillators: OscillatorNode[];
  gain: GainNode;
}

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
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  currentTime(): number | null {
    return this.ctx ? this.ctx.currentTime : null;
  }

  private makeVoice(ctx: AudioContext, midi: number, velocity: number, when: number, durSec: number | null): Voice {
    const gain = ctx.createGain();
    const peak = 0.08 + 0.22 * Math.min(1, Math.max(0.1, velocity / 127));
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(peak * 0.45, when + 0.35);
    gain.connect(this.master!);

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

    const voice: Voice = { oscillators: [body, shine], gain };
    if (durSec !== null) this.release(ctx, voice, when + durSec);
    return voice;
  }

  private release(ctx: AudioContext, voice: Voice, when: number): void {
    const t = Math.max(when, ctx.currentTime);
    try {
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setTargetAtTime(0.0001, t, 0.06);
      for (const o of voice.oscillators) o.stop(t + 0.4);
    } catch {
      /* voce già fermata */
    }
  }

  noteOn(midi: number, velocity = 80): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.noteOff(midi);
    this.voices.set(midi, this.makeVoice(ctx, midi, velocity, ctx.currentTime, null));
  }

  noteOff(midi: number): void {
    const voice = this.voices.get(midi);
    if (!voice || !this.ctx) return;
    this.voices.delete(midi);
    this.release(this.ctx, voice, this.ctx.currentTime);
  }

  allOff(): void {
    for (const midi of [...this.voices.keys()]) this.noteOff(midi);
  }

  /** Clic del metronomo all'istante `when` (tempo del contesto audio). */
  click(when: number, accent: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = Math.max(when, ctx.currentTime);
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = accent ? 1568 : 1046;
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
      this.previewVoices.push(this.makeVoice(ctx, e.midi, 84, t0 + e.startSec, e.durSec));
      end = Math.max(end, e.startSec + e.durSec);
    }
    this.previewEnd = onEnd ?? null;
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

  get previewing(): boolean {
    return this.previewTimer !== null;
  }

  stopPreview(): void {
    this.previewToken++;
    if (this.previewTimer !== null) {
      window.clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    if (this.ctx) for (const v of this.previewVoices) this.release(this.ctx, v, this.ctx.currentTime);
    this.previewVoices = [];
    const cb = this.previewEnd;
    this.previewEnd = null;
    cb?.();
  }
}
