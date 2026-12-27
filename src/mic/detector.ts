import { Fft } from './fft';

/**
 * Riconoscimento delle note di un pianoforte dal microfono, in tempo reale e senza reti neurali.
 *
 * Come lavora:
 *  1. un rivelatore di attacchi guarda quanto cresce lo spettro da un istante all'altro;
 *  2. a ogni attacco confronta il suono di PRIMA con quello di DOPO, su finestre uguali e via via
 *     più lunghe (46, 70, 93, 139, 186 ms): contano solo le righe nuove o cresciute, così le note
 *     che stanno ancora risuonando non disturbano;
 *  3. per ogni nota candidata cerca le sue armoniche tra le righe nuove. Se l'app sa quali note
 *     aspetta (`setExpected`) verifica quelle, che è molto più affidabile; altrimenti sceglie la
 *     nota che spiega meglio ciò che è comparso.
 *
 * Limiti voluti: gli accordi «al buio» sono riconosciuti solo quando sono chiari; due note a
 * distanza di ottava non si distinguono da una sola; dinamica e pedale non vengono letti.
 * Il modulo è puro (riceve campioni, restituisce eventi): si prova senza microfono.
 */

export interface MicNoteOn {
  type: 'noteOn';
  midi: number;
  /** Forza stimata 1–127: indicativa, dipende da microfono e distanza. */
  velocity: number;
  /** Campione (contato dall'inizio dell'ascolto) in cui è cominciato l'attacco. */
  sample: number;
  /** La nota era tra quelle attese. */
  expected: boolean;
}

export interface MicNoteOff {
  type: 'noteOff';
  midi: number;
  sample: number;
}

export type MicEvent = MicNoteOn | MicNoteOff;

export interface MicDetectorOptions {
  sampleRate: number;
  /** Estensione dello strumento: fuori di qui non si cercano note. */
  lowest?: number;
  highest?: number;
  /** 0 = sente solo note decise, 1 = sente anche note molto leggere (più falsi allarmi). */
  sensitivity?: number;
  /** Accordatura dello strumento rispetto a La = 440 Hz, in centesimi di semitono. */
  tuningCents?: number;
}

/** Quanto l'app sa di ciò che sta per essere suonato. */
export interface MicHints {
  /** Note attese adesso (per esempio quelle del passo corrente). */
  midis: readonly number[];
  /**
   * Quali di quelle note vanno suonate insieme. Se manca, tutte insieme (un solo accordo).
   * Serve nella pratica a tempo, dove si aspettano anche le note dei passi vicini: due note
   * attese in momenti diversi non devono «prestarsi» le armoniche.
   */
  chords?: ReadonlyArray<readonly number[]>;
  /** Esercizi di solo ritmo: conta l'attacco, qualunque nota sia. */
  any?: boolean;
}

interface Peak {
  /** Frequenza interpolata, in Hz. */
  f: number;
  /** Ampiezza dopo l'attacco. */
  a: number;
  /** Quanto è cresciuta rispetto a prima dell'attacco (≥ 0). */
  nov: number;
  /** Rapporto dopo/prima. */
  ratio: number;
  /** Quanto sporge dal rumore che ha intorno. */
  snr: number;
}

interface Evidence {
  midi: number;
  /** Armoniche previste nell'intervallo udibile. */
  predicted: number;
  matched: number;
  /** Armoniche trovate ben sopra il rumore. */
  strong: number;
  /** Tra le prime quattro armoniche: previste e trovate. */
  lowPredicted: number;
  lowMatched: number;
  /** La fondamentale doveva sentirsi bene (sopra i 250 Hz) e non c'è. */
  rootMissing: boolean;
  /** La fondamentale è sopra i 100 Hz e non c'è: al buio basta questo per non credere alla nota. */
  rootAbsent: boolean;
  /** Nessuna delle due armoniche più basse che un microfono qualunque sente (sopra i 100 Hz) è stata trovata. */
  bottomMissing: boolean;
  /** Armoniche della nota in tutto, comprese quelle su cui non si può dire nulla. */
  windows: number;
  /** Somma delle novità delle armoniche trovate. */
  explained: number;
  /** Novità dell'armonica più forte: dice quanto è forte la nota senza dipendere da quante armoniche si sono trovate. */
  top: number;
  /** Quota pesata delle armoniche previste che sono state trovate. */
  completeness: number;
  odd: number;
  even: number;
  /** Armoniche dispari su cui si è potuto dire qualcosa (trovate o mancanti). */
  oddSeen: number;
  /** Armoniche che suonavano già prima dell'attacco: se sono parecchie, la nota stava risuonando. */
  held: number;
  /** Armoniche dispari coperte da righe che c'erano già: non si può dire se ci sono. */
  oddHidden: number;
  /** Indici delle righe usate. */
  used: number[];
  score: number;
  /** Scostamento medio delle prime armoniche trovate dall'altezza nominale, in centesimi. */
  cents: number;
}

interface Sighting {
  /** In quante valutazioni la nota ha retto finora. */
  count: number;
  /** Forza (armonica più forte), altezza e finestra della valutazione precedente. */
  strength: number;
  cents: number;
  length: number;
}

/** Quanto bisogna essere sicuri prima di comunicare una nota. */
interface Policy {
  /** Valutazioni in cui la nota deve reggere. */
  sightings: number;
  /** Finestra minima (in finestre corte) a cui si può comunicare. */
  minWindow: number;
  /** Crescita massima rispetto alla valutazione precedente. */
  growth: number;
  /** Spostamento massimo dell'altezza rispetto alla valutazione precedente, in multipli di quello solito per un pianoforte. */
  drift: number;
}

interface PendingOnset {
  sample: number;
  next: number;
  emitted: Set<number>;
  /** Note candidate viste nelle valutazioni precedenti, in attesa di conferma. */
  seen: Map<number, Sighting>;
  /** Versione delle note attese quando l'attacco è stato aperto. */
  version: number;
  /** La nota che spiegava meglio l'attacco alla valutazione precedente: serve a riconoscere una voce. */
  watch: { midi: number; cents: number; length: number } | null;
  /** Vincitore «al buio» della valutazione precedente. */
  lastBlind: number | null;
  lastWrong: number | null;
  done: boolean;
  maskTones: number[] | null;
}

interface ActiveNote {
  midi: number;
  since: number;
  peak: number;
  low: number;
}

const A4 = 440;
const LN2 = Math.LN2;

export function midiToHz(midi: number, tuningCents = 0): number {
  return A4 * Math.pow(2, (midi - 69) / 12 + tuningCents / 1200);
}

/** Inarmonicità tipica delle corde di un pianoforte: le armoniche alte sono un po' crescenti. */
export function typicalInharmonicity(midi: number): number {
  return midi >= 45 ? Math.exp(-9.5 + 0.092 * (midi - 45)) : Math.exp(-9.5 + 0.045 * (45 - midi));
}

const TOLERANCE_CENTS = 30;
const MAX_STRETCH_CENTS = 45;
/** Tolleranza massima attorno a un'armonica: 45 centesimi, meno di mezzo semitono. */
const WIDEST = Math.pow(2, 45 / 1200) - 1;
const F_MIN = 55;
const F_MAX = 6500;

interface PartialWindow {
  /** Frequenza nominale dell'armonica (senza inarmonicità) e la stessa con l'inarmonicità massima. */
  f: number;
  top: number;
  lo: number;
  hi: number;
  weight: number;
  odd: boolean;
  low: boolean;
  /** Fondamentale in una zona che qualunque microfono sente. */
  root: boolean;
}

function partialWindows(midi: number, tuningCents: number, fMax: number): PartialWindow[] {
  const f0 = midiToHz(midi, tuningCents);
  const b = typicalInharmonicity(midi) * 3;
  const maxH = midi < 48 ? 14 : midi < 60 ? 11 : midi < 72 ? 9 : midi < 84 ? 6 : midi < 96 ? 4 : 2;
  // Gli accordatori «allargano» le ottave: gli acuti estremi sono un po' crescenti, i bassi profondi
  // un po' calanti. La tolleranza segue la stessa piega.
  const below = Math.pow(2, (TOLERANCE_CENTS + Math.max(0, 48 - midi)) / 1200);
  const above = Math.pow(2, (TOLERANCE_CENTS + Math.max(0, midi - 84) * 1.5) / 1200);
  const out: PartialWindow[] = [];
  for (let h = 1; h <= maxH; h++) {
    const stretch = Math.sqrt(1 + b * h * h);
    const cents = (1200 * Math.log(stretch)) / LN2;
    // La fondamentale c'è sempre; le armoniche troppo «stirate» finirebbero sul semitono vicino.
    if (h > 1 && cents > MAX_STRETCH_CENTS) break;
    const f = f0 * h;
    if (f * stretch > fMax) break;
    // Sotto i ~100 Hz molti microfoni (telefoni, portatili) non sentono quasi nulla: l'armonica
    // conta poco, così una fondamentale mancante non fa scartare una nota grave.
    const audible = f < 70 ? 0.15 : f < 110 ? 0.4 : f < 160 ? 0.7 : 1;
    const rank = h <= 4 ? 1 : h <= 6 ? 0.8 : h <= 8 ? 0.6 : 0.45;
    const top = h === 1 ? f : f * stretch;
    out.push({ f, top, lo: f / below, hi: top * above, weight: audible * rank, odd: h % 2 === 1, low: h <= 4 && f >= 100, root: h === 1 && f >= 250 });
  }
  return out;
}

/** Percentile basso dello spettro a blocchi: è il «pavimento» di rumore attorno a ogni riga. */
function spectralFloor(mag: Float32Array, lo: number, hi: number, block: number, out: Float32Array, scratch: Float32Array): void {
  const centers: number[] = [];
  const values: number[] = [];
  for (let start = lo; start < hi; start += block >> 1) {
    const end = Math.min(hi, start + block);
    const n = end - start;
    if (n < 8) break;
    const part = scratch.subarray(0, n);
    for (let i = 0; i < n; i++) part[i] = mag[start + i];
    part.sort();
    centers.push(start + n / 2);
    values.push(part[Math.floor(n * 0.3)]);
  }
  let j = 0;
  for (let k = lo; k < hi; k++) {
    while (j + 1 < centers.length && centers[j + 1] < k) j++;
    if (centers.length === 0) out[k] = 0;
    else if (k <= centers[0]) out[k] = values[0];
    else if (j + 1 >= centers.length) out[k] = values[centers.length - 1];
    else out[k] = values[j] + ((values[j + 1] - values[j]) * (k - centers[j])) / (centers[j + 1] - centers[j]);
  }
}

/** Finestre di confronto dopo l'attacco, in multipli della finestra corta (~23 ms). */
const EVALS = [1.5, 2, 3, 4, 6, 8];
/**
 * Una nota attesa si conferma in fretta (se arriva proprio quella, è quasi certamente il pianoforte).
 * Senza indicazioni serve più prudenza; per dire «hai sbagliato» ne serve molta, e si può aspettare.
 */
const POLICIES: Record<'expected' | 'blind' | 'wrong' | 'any', Policy> = {
  expected: { sightings: 2, minWindow: 0, growth: 1.3, drift: 1.6 },
  blind: { sightings: 2, minWindow: 0, growth: 1.25, drift: 1.3 },
  wrong: { sightings: 3, minWindow: 6, growth: 1.15, drift: 1 },
  any: { sightings: 2, minWindow: 0, growth: 3, drift: 1e9 },
};
/** Ottava sopra di una nota accettata: le armoniche pari devono valere almeno questa quota delle dispari. */
const OCTAVE_EVEN_SHARE = 0.3;
/** Una nota che triplica di forza a 70 ms e più dall'attacco non è una corda percossa. */
const SWELL = 3;
/** Da questa nota in su (Fa♯6) l'inarmonicità lascia una sola armonica utile. */
const HIGH_FROM = 90;
/** Per quanti secondi si resta in guardia dopo aver sentito qualcosa che somiglia a una voce. */
const WARY_SECONDS = 4;
/** Chiave fittizia per l'attacco «qualunque nota» degli esercizi di ritmo. */
const ANY_KEY = -1;
/** Crescita minima perché una riga conti come «nuova». */
const NEW_RATIO = 2;
/** Per una nota attesa basta meno: può essere ribattuta su un suono ancora vivo. */
const EXPECTED_RATIO = 1.35;
/** Dove sta l'attacco rispetto alla fine della finestra corta con il flusso più alto, in passi. */
const SHORT_BACK = 1.35;
/** Senza un picco chiaro del flusso corto: l'attacco sta circa qui prima della soglia superata, in passi. */
const LONG_BACK = 3;

export class MicDetector {
  readonly sampleRate: number;
  private lowest: number;
  private highest: number;
  private sensitivity: number;
  private tuningCents: number;

  /** Finestra corta, suo passo, finestra lunga del rivelatore di attacchi. */
  private readonly ns: number;
  private readonly hop: number;
  private readonly nl: number;
  private readonly fftS: Fft;
  private readonly fftL: Fft;
  private readonly ffts = new Map<number, Fft>();

  private readonly ring: Float32Array;
  private total = 0;
  private framed = 0;
  private frame = 0;

  // ---- rivelatore di attacchi ----
  private readonly magS: Float32Array;
  private readonly magL: Float32Array;
  private readonly logsS: Float32Array[];
  private readonly logsL: Float32Array[];
  private readonly fluxS = new Float32Array(32);
  private readonly fluxL = new Float32Array(64);
  private ambientS = 1e-4;
  private ambientL = 1e-4;
  private armed = true;
  private peakSince = 0;
  private lowSince = 0;
  private lastOnsetFrame = -100;
  private lastOnsetSample = -1e9;
  /** Fino a questo campione si sospetta che qualcuno stia parlando. */
  private waryUntil = -1e9;
  private readonly sortBuf: Float32Array;

  // ---- valutazione delle altezze ----
  private readonly pre: Float32Array;
  private readonly post: Float32Array;
  private readonly floorBuf: Float32Array;
  private readonly scratch = new Float32Array(512);
  private windows = new Map<number, PartialWindow[]>();
  private pending: PendingOnset[] = [];
  private readonly lastEmit = new Map<number, number>();
  private active = new Map<number, ActiveNote>();
  private loudest = 1e-3;

  private hints: { midis: number[]; chords: number[][]; any: boolean; key: string } | null = null;
  private hintsVersion = 0;
  /** Larghezza di una riga nella valutazione in corso, in Hz. */
  private resolution = 0;
  /** Nella valutazione in corso sta suonando un clic del metronomo. */
  private clicked = false;
  private mutes: Array<[number, number]> = [];
  private tones: Array<{ from: number; to: number; freqs: number[] }> = [];

  /** L'accordatura si adatta da sola alle note sentite. */
  autoTuning = true;
  private tuningSamples: number[] = [];
  private gridSamples: number[] = [];

  /** Livello dell'ultimo blocco (RMS, 0–1): serve allo schermo di prova. */
  level = 0;
  /** Attacchi visti dall'inizio (anche quelli che non sono diventati note). */
  onsets = 0;
  /** Prudenza richiesta nei tre casi (modificabile per la messa a punto). */
  policies = POLICIES;
  /** Solo per la messa a punto: riceve una riga di testo per ogni valutazione. */
  trace: ((line: string) => void) | null = null;

  constructor(options: MicDetectorOptions) {
    this.sampleRate = options.sampleRate;
    this.lowest = options.lowest ?? 21;
    this.highest = options.highest ?? 108;
    this.sensitivity = options.sensitivity ?? 0.5;
    this.tuningCents = options.tuningCents ?? 0;
    // ~23 ms: 1024 campioni a 44,1 e 48 kHz, 512 a 22–24 kHz, 256 a 16 kHz circa.
    this.ns = 1 << Math.max(8, Math.round(Math.log2(this.sampleRate * 0.0225)));
    this.hop = this.ns >> 1;
    this.nl = this.ns * 4;
    this.fftS = new Fft(this.ns);
    this.fftL = new Fft(this.nl);
    const longest = this.ns * EVALS[EVALS.length - 1];
    this.ring = new Float32Array(longest * 4);
    this.magS = new Float32Array(this.ns >> 1);
    this.magL = new Float32Array(this.nl >> 1);
    this.logsS = Array.from({ length: 3 }, () => new Float32Array(this.ns >> 1));
    this.logsL = Array.from({ length: 7 }, () => new Float32Array(this.nl >> 1));
    this.sortBuf = new Float32Array(this.nl >> 1);
    this.pre = new Float32Array(longest >> 1);
    this.post = new Float32Array(longest >> 1);
    this.floorBuf = new Float32Array(longest >> 1);
  }

  // ---- impostazioni --------------------------------------------------------

  setRange(lowest: number, highest: number): void {
    this.lowest = Math.max(21, Math.min(lowest, highest));
    this.highest = Math.min(108, Math.max(lowest, highest));
  }

  setSensitivity(value: number): void {
    this.sensitivity = Math.max(0, Math.min(1, value));
  }

  setTuning(cents: number): void {
    if (cents === this.tuningCents) return;
    this.tuningCents = cents;
    this.windows.clear();
  }

  /** Note attese adesso; `null` = nessuna indicazione (riconoscimento «al buio»). */
  setExpected(hints: MicHints | null): void {
    let next: { midis: number[]; chords: number[][]; any: boolean; key: string } | null = null;
    if (hints && (hints.midis.length > 0 || hints.any)) {
      const midis = [...new Set(hints.midis)].sort((a, b) => a - b);
      const chords = (hints.chords ?? [midis]).map((c) => [...new Set(c)].sort((a, b) => a - b)).filter((c) => c.length > 0);
      next = { midis, chords, any: !!hints.any, key: `${hints.any ? 'q' : ''}${chords.map((c) => c.join(',')).join('|')}/${midis.join(',')}` };
    }
    if ((next?.key ?? null) === (this.hints?.key ?? null)) return;
    this.hints = next;
    // Gli attacchi ancora in esame sono cominciati con altre attese: lo si ricorda.
    this.hintsVersion++;
  }

  /** Da ignorare: in questo tratto (campioni) sta suonando l'app stessa. */
  mute(fromSample: number, toSample: number): void {
    const stale = this.total - this.sampleRate;
    this.mutes = this.mutes.filter((m) => m[1] >= stale);
    this.mutes.push([fromSample, toSample]);
  }

  /** Un suono noto dell'app (il clic del metronomo): le sue righe non contano come note. */
  maskTones(fromSample: number, toSample: number, freqs: number[]): void {
    const stale = this.total - this.sampleRate;
    this.tones = this.tones.filter((t) => t.to >= stale);
    this.tones.push({ from: fromSample, to: toSample, freqs });
  }

  /** Campioni ricevuti finora. */
  get position(): number {
    return this.total;
  }

  /** Accordatura in uso (centesimi rispetto a La = 440 Hz): quella impostata o quella imparata dalle note. */
  get tuning(): number {
    return this.tuningCents;
  }

  /** Dimentica le note in corso (per esempio quando l'ascolto riprende dopo una pausa). */
  reset(): void {
    this.pending = [];
    this.active.clear();
    this.lastEmit.clear();
    this.mutes = [];
    this.tones = [];
    this.waryUntil = -1e9;
  }

  // ---- ingresso ------------------------------------------------------------

  /** Aggiunge campioni (mono, −1…1) e restituisce le note riconosciute nel frattempo. */
  push(samples: Float32Array): MicEvent[] {
    const events: MicEvent[] = [];
    const len = this.ring.length;
    let sum = 0;
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i];
      sum += v * v;
      this.ring[this.total % len] = v;
      this.total++;
      if (this.total - this.framed >= this.hop) {
        this.framed = this.total;
        this.frameStep(events);
        this.evaluatePending(events);
      }
    }
    if (samples.length > 0) this.level = Math.sqrt(sum / samples.length);
    return events;
  }

  // ---- attacchi --------------------------------------------------------------

  private median(mag: Float32Array, lo: number, hi: number): number {
    const n = hi - lo;
    const sorted = this.sortBuf.subarray(0, n);
    for (let i = 0; i < n; i++) sorted[i] = mag[lo + i];
    sorted.sort();
    // Mai sotto il fruscio di un microfono molto silenzioso: nel silenzio perfetto di un file
    // qualunque briciola sembrerebbe un attacco.
    return Math.max(1.5e-5, sorted[n >> 1]);
  }

  /** Flusso spettrale: somma di quanto le righe sono cresciute (in scala logaritmica) rispetto a `back` finestre fa. */
  private fluxOf(mag: Float32Array, logs: Float32Array[], back: number, ambient: number, kLo: number, kHi: number): number {
    const cur = logs[this.frame % logs.length];
    const ref = logs[(this.frame + logs.length - back) % logs.length];
    const gate = 1 / (2 * ambient);
    let flux = 0;
    for (let k = kLo; k <= kHi; k++) {
      const l = Math.log(1 + mag[k] * gate);
      cur[k] = l;
      const r = Math.max(ref[k - 1], ref[k], ref[k + 1]) + 0.5;
      if (l > r) flux += l - r;
    }
    return this.frame >= back ? flux : 0;
  }

  private follow(ambient: number, median: number): number {
    // Verso il basso subito, verso l'alto piano: una nota tenuta non deve passare per rumore di fondo.
    return median < ambient ? ambient + (median - ambient) * 0.2 : Math.min(median, ambient * 1.003);
  }

  private frameStep(events: MicEvent[]): void {
    const end = this.total;
    const binS = this.sampleRate / this.ns;
    const binL = this.sampleRate / this.nl;
    const top = Math.min(7000, this.sampleRate * 0.45);
    const sLo = Math.max(2, Math.ceil(80 / binS));
    const sHi = Math.min((this.ns >> 1) - 2, Math.floor(top / binS));
    const lLo = Math.max(2, Math.ceil(80 / binL));
    const lHi = Math.min((this.nl >> 1) - 2, Math.floor(top / binL));
    const magS = this.fftS.magnitudes(this.ring, end, this.magS, this.ns, sHi + 2);
    const magL = this.fftL.magnitudes(this.ring, end, this.magL, this.nl, lHi + 2);

    if (this.frame % 4 === 0) {
      this.ambientS = this.follow(this.ambientS, this.median(magS, sLo, sHi));
      this.ambientL = this.follow(this.ambientL, this.median(magL, lLo, lHi));
    }
    const fS = this.fluxOf(magS, this.logsS, 2, this.ambientS, sLo, sHi);
    const fL = this.fluxOf(magL, this.logsL, 6, this.ambientL, lLo, lHi);
    this.fluxS[this.frame & 31] = fS;
    this.fluxL[this.frame & 63] = fL;

    // Soglia: un tanto fisso (dipende dalla sensibilità) più il doppio del flusso abituale.
    const hist = this.sortBuf.subarray(0, 40);
    for (let i = 0; i < 40; i++) hist[i] = this.fluxL[(this.frame - 8 - i) & 63];
    hist.sort();
    const threshold = 8 - 6 * this.sensitivity + 2 * hist[20];

    let trigger = false;
    if (this.armed) {
      trigger = fL >= threshold;
    } else {
      // Un'altra nota mentre il flusso della prima è ancora alto: una discesa seguita da una salita netta.
      const again = this.lowSince < this.peakSince * 0.8 && fL >= this.lowSince * 1.5 + threshold;
      if (again && this.frame - this.lastOnsetFrame >= 5) {
        trigger = true;
      } else {
        if (fL >= this.peakSince) {
          this.peakSince = fL;
          this.lowSince = fL;
        } else if (fL < this.lowSince) {
          this.lowSince = fL;
        }
        // Si torna pronti solo quando il flusso è sceso sotto la soglia: finché la finestra lunga si
        // riempie della nota appena partita il flusso resta alto, e non è un altro attacco.
        if (fL < threshold * 0.6) this.armed = true;
      }
    }
    if (trigger && this.frame - this.lastOnsetFrame >= 4) {
      this.armed = false;
      this.peakSince = fL;
      this.lowSince = fL;
      this.lastOnsetFrame = this.frame;
      // Il momento esatto lo dà la finestra corta: il suo flusso ha un picco proprio sull'attacco.
      // Si guarda solo dopo l'attacco precedente, per non trovare di nuovo quello.
      const earliest = this.lastOnsetSample + this.ns;
      let best = 0;
      let bestAt = -1;
      for (let back = 0; back <= 9; back++) {
        if (end - Math.round((back + SHORT_BACK) * this.hop) < earliest) break;
        const v = this.fluxS[(this.frame - back) & 31];
        if (v > best) {
          best = v;
          bestAt = back;
        }
      }
      const sample = best >= 3 ? end - Math.round((bestAt + SHORT_BACK) * this.hop) : end - LONG_BACK * this.hop;
      if (sample >= earliest) {
        this.lastOnsetSample = sample;
        this.openOnset(Math.max(0, sample));
      }
    }
    this.frame++;
    this.trackActive(magS, binS, end, events);
  }

  private isMuted(sample: number): boolean {
    for (const [from, to] of this.mutes) if (sample >= from && sample <= to) return true;
    return false;
  }

  private openOnset(sample: number): void {
    this.onsets++;
    if (this.isMuted(sample)) return;
    // Le note di un accordo non partono mai insieme al millisecondo: un attacco entro 60 ms da un
    // altro ancora in esame è lo stesso gesto, e le sue note compaiono nelle finestre successive.
    for (const p of this.pending) if (!p.done && sample - p.sample < this.sampleRate * 0.06) return;
    // Un attacco nuovo chiude le valutazioni di quello prima: da qui in poi le righe nuove sono sue.
    for (const p of this.pending) p.done = true;
    this.pending.push({ sample, next: 0, emitted: new Set(), seen: new Map(), version: this.hintsVersion, watch: null, lastBlind: null, lastWrong: null, done: false, maskTones: null });
  }

  // ---- altezze ---------------------------------------------------------------

  private evaluatePending(events: MicEvent[]): void {
    if (this.pending.length === 0) return;
    for (const onset of this.pending) {
      while (!onset.done && onset.next < EVALS.length) {
        const length = EVALS[onset.next] * this.ns;
        if (onset.sample - (this.ns >> 3) + length > this.total) break;
        this.evaluate(onset, length, events);
        onset.next++;
      }
      if (onset.next >= EVALS.length) onset.done = true;
    }
    this.pending = this.pending.filter((p) => !p.done);
  }

  private fft(size: number): Fft {
    let f = this.ffts.get(size);
    if (!f) {
      f = new Fft(size);
      this.ffts.set(size, f);
    }
    return f;
  }

  /** Righe dello spettro dopo l'attacco, ognuna con quanto è cresciuta rispetto a prima. */
  private peaks(onset: PendingOnset, length: number): Peak[] {
    // Suoni noti dell'app (il clic del metronomo) che cadono in questa finestra: le loro righe non contano.
    const from = onset.sample - (this.ns >> 3);
    for (const t of this.tones) {
      if (t.from <= from + length && t.to >= from - this.ns) onset.maskTones = [...new Set([...(onset.maskTones ?? []), ...t.freqs])];
    }
    let size = this.ns;
    while (size < length) size <<= 1;
    const fft = this.fft(size);
    const lead = this.ns >> 3;
    const guard = (this.ns * 3) >> 3;
    const binHz = this.sampleRate / size;
    const pad = size / length;
    const kLo = Math.max(3, Math.floor(F_MIN / binHz));
    const kHi = Math.min((size >> 1) - 4, Math.ceil(Math.min(F_MAX, this.sampleRate * 0.45) / binHz));
    const preEnd = onset.sample - guard;
    const pre = this.pre;
    if (preEnd >= length) fft.magnitudes(this.ring, preEnd, pre, length, kHi + 4);
    else pre.fill(0, 0, size >> 1);
    const post = fft.magnitudes(this.ring, onset.sample - lead + length, this.post, length, kHi + 4);

    const floor = this.floorBuf;
    spectralFloor(post, kLo, kHi, Math.min(this.scratch.length, Math.max(16, Math.round(size / 85))), floor, this.scratch);
    const absMin = Math.max(2e-5, this.ambientL * 1.5);
    const reach = Math.min(3, Math.ceil(pad));
    const out: Peak[] = [];
    const bins: number[] = [];
    for (let k = kLo; k < kHi; k++) {
      const b = post[k];
      if (b <= post[k - 1] || b < post[k + 1]) continue;
      const ground = Math.max(floor[k], absMin);
      if (b < ground * 3.2) continue;
      const la = Math.log(post[k - 1] + 1e-12);
      const lb = Math.log(b);
      const lc = Math.log(post[k + 1] + 1e-12);
      const den = la - 2 * lb + lc;
      const p = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (la - lc)) / den)) : 0;
      const f = (k + p) * binHz;
      if (onset.maskTones && onset.maskTones.some((t) => Math.abs(f - t) < t * 0.03)) continue;
      const a = Math.exp(lb - 0.25 * (la - lc) * p);
      let ref = 0;
      for (let d = -reach; d <= reach; d++) ref = Math.max(ref, pre[k + d]);
      out.push({ f, a, nov: Math.max(0, a - ref), ratio: a / Math.max(ref, ground * 0.5), snr: a / ground });
      bins.push(k + p);
    }
    // Le righe forti hanno ai lati piccoli «echi» dovuti alla finestra: non sono note.
    let maxNov = 0;
    for (const p of out) if (p.nov > maxNov) maxNov = p.nov;
    const kept: Peak[] = [];
    for (let i = 0; i < out.length; i++) {
      const me = out[i];
      if (me.nov < maxNov * 0.01) me.ratio = Math.min(me.ratio, 1);
      let echo = false;
      for (let j = i - 1; j >= 0 && bins[i] - bins[j] <= 12.5 * pad && !echo; j--) echo = isEcho(me.a, out[j].a, (bins[i] - bins[j]) / pad);
      for (let j = i + 1; j < out.length && bins[j] - bins[i] <= 12.5 * pad && !echo; j++) echo = isEcho(me.a, out[j].a, (bins[j] - bins[i]) / pad);
      if (!echo) kept.push(me);
    }
    return kept;
  }

  private windowsFor(midi: number): PartialWindow[] {
    let w = this.windows.get(midi);
    if (!w) {
      w = partialWindows(midi, this.tuningCents, Math.min(F_MAX, this.sampleRate * 0.45));
      this.windows.set(midi, w);
    }
    return w;
  }

  /**
   * Cerca le armoniche di una nota tra le righe cresciute almeno di `minRatio`.
   * `skip` salta le armoniche che coincidono con quelle di altre note (per chiedersi che cosa
   * una nota spiega «di suo»).
   */
  private evidence(midi: number, peaks: Peak[], minRatio: number, taken: Uint8Array | null, skip: readonly number[] | null = null): Evidence {
    const windows = this.windowsFor(midi);
    const strongSnr = 7 - 4 * this.sensitivity;
    let matched = 0;
    let strong = 0;
    let lowPredicted = 0;
    let lowMatched = 0;
    let explained = 0;
    let top = 0;
    let got = 0;
    let all = 0;
    let odd = 0;
    let even = 0;
    let oddSeen = 0;
    let oddHidden = 0;
    let held = 0;
    let predicted = 0;
    let rootMissing = false;
    let rootAbsent = false;
    let centsSum = 0;
    let centsCount = 0;
    let bottomSeen = 0;
    let bottomFound = 0;
    const used: number[] = [];
    let start = 0;
    // Con una finestra corta la frequenza di una riga grave si stima a un quinto di riga circa:
    // la tolleranza si allarga di conseguenza, senza mai arrivare a metà del semitono vicino.
    const blur = this.resolution * 0.2;
    for (const w of windows) {
      if (skip && this.overlaps(w, skip)) continue;
      const extra = Math.min(blur, w.f * WIDEST);
      const lo = Math.min(w.lo, w.f - extra);
      const hi = Math.max(w.hi, w.top + extra);
      while (start < peaks.length && peaks[start].f < lo) start++;
      let best = -1;
      let unknown = false;
      let old = false;
      for (let i = start; i < peaks.length && peaks[i].f <= hi; i++) {
        // Una riga che c'era già (una nota che risuona) o già attribuita a un'altra nota
        // non prova né smentisce questa.
        if (peaks[i].ratio < minRatio || (taken && taken[i])) {
          unknown = true;
          if (peaks[i].ratio < NEW_RATIO && peaks[i].snr >= 4 && !(taken && taken[i])) old = true;
          continue;
        }
        if (peaks[i].ratio < NEW_RATIO && peaks[i].snr >= 4) old = true;
        if (best < 0 || peaks[i].nov > peaks[best].nov) best = i;
      }
      if (old) held++;
      if (best < 0 && unknown) {
        if (w.odd) oddHidden++;
        continue;
      }
      predicted++;
      all += w.weight;
      if (w.odd) oddSeen++;
      if (w.low) lowPredicted++;
      const bottom = w.f >= 100 && bottomSeen < 2;
      if (bottom) bottomSeen++;
      if (best < 0) {
        if (w.root) rootMissing = true;
        if (w === windows[0] && w.f >= 100) rootAbsent = true;
        continue;
      }
      if (bottom) bottomFound++;
      if (w.low) {
        centsSum += (1200 * Math.log(peaks[best].f / w.f)) / LN2;
        centsCount++;
      }
      matched++;
      if (peaks[best].snr >= strongSnr) strong++;
      if (w.low) lowMatched++;
      got += w.weight;
      explained += peaks[best].nov;
      if (peaks[best].nov > top) top = peaks[best].nov;
      if (w.odd) odd += peaks[best].nov;
      else even += peaks[best].nov;
      used.push(best);
    }
    const completeness = all > 0 ? got / all : 0;
    const bottomMissing = bottomSeen > 0 && bottomFound === 0;
    return { midi, predicted, matched, strong, lowPredicted, lowMatched, rootMissing, rootAbsent, bottomMissing, windows: windows.length, explained, top, completeness, odd, even, oddSeen, held, oddHidden, used, score: explained * Math.pow(completeness, 1.5), cents: centsCount > 0 ? centsSum / centsCount : 0 };
  }

  private overlaps(w: PartialWindow, midis: readonly number[]): boolean {
    for (const m of midis) for (const v of this.windowsFor(m)) if (v.lo <= w.hi && v.hi >= w.lo) return true;
    return false;
  }

  /**
   * La nota ha abbastanza armoniche, comprese quelle basse, per essere creduta.
   * `again`: la nota sta già risuonando e potrebbe essere stata ribattuta; allora molte sue
   * armoniche c'erano già e bastano meno prove.
   */
  private solid(ev: Evidence, minCompleteness: number, again = false): boolean {
    if (ev.predicted === 0 || ev.rootMissing || ev.bottomMissing) return false;
    // Quante armoniche servono dipende da quante ne ha la nota, non da quante si riescono a giudicare:
    // una sola riga nuova sopra una nota che risuona non basta a dire che è stata ribattuta.
    const need = Math.min(ev.windows, ev.windows >= 6 && !again ? 3 : 2);
    if (ev.matched < need || ev.strong < Math.min(2, need)) return false;
    if (ev.lowMatched === 0 || ev.lowMatched * 2 < ev.lowPredicted) return false;
    if (ev.completeness < minCompleteness) return false;
    // Una nota che risuona, ribattuta, somma le armoniche nuove alle vecchie in modo imprevedibile:
    // le prove qui sotto non valgono.
    if (again) return true;
    // Solo armoniche pari (le dispari mancano o non sono cresciute): è la stessa nota un'ottava sopra.
    // Vale anche quando la fondamentale è coperta da un suono che c'era già: decidono le dispari.
    return !(ev.predicted >= 3 && ev.oddSeen + ev.oddHidden > 0 && ev.odd < ev.even * 0.06);
  }

  /**
   * Prima stima dell'accordatura, senza bisogno di riconoscere le note: le righe più forti di ogni
   * attacco (fondamentale e prime armoniche) cadono tutte alla stessa distanza dalla griglia dei
   * semitoni. Se quella distanza è netta e lontana da quella in uso, la si adotta. Serve ai
   * pianoforti molto calanti, le cui note altrimenti non verrebbero riconosciute affatto.
   */
  private learnGrid(peaks: Peak[]): void {
    if (!this.autoTuning || this.tuningSamples.length >= 6) return;
    const strong = peaks.filter((p) => p.ratio >= NEW_RATIO && p.snr >= 8 && p.f >= 100 && p.f <= 2500).sort((a, b) => b.nov - a.nov).slice(0, 4);
    for (const p of strong) {
      const cents = (1200 * Math.log(p.f / A4)) / LN2;
      this.gridSamples.push(((((cents % 100) + 150) % 100) + 100) % 100 - 50);
    }
    while (this.gridSamples.length > 60) this.gridSamples.shift();
    if (this.gridSamples.length < 12 || strong.length === 0) return;
    // Istogramma circolare a passi di 5 centesimi, lisciato con i vicini.
    const bins = new Float32Array(20);
    for (const c of this.gridSamples) bins[Math.floor((c + 50) / 5) % 20]++;
    let best = 0;
    let bestSum = 0;
    for (let i = 0; i < 20; i++) {
      const sum = bins[(i + 19) % 20] + bins[i] + bins[(i + 1) % 20];
      if (sum > bestSum) {
        bestSum = sum;
        best = i;
      }
    }
    if (bestSum < this.gridSamples.length * 0.45) return;
    const center = best * 5 - 47.5;
    let total = 0;
    let count = 0;
    for (const c of this.gridSamples) {
      let d = c - center;
      if (d > 50) d -= 100;
      if (d < -50) d += 100;
      if (Math.abs(d) <= 10) {
        total += d;
        count++;
      }
    }
    let estimate = Math.round(center + total / Math.max(1, count));
    if (estimate >= 50) estimate -= 100;
    if (estimate < -50) estimate += 100;
    if (Math.abs(estimate - this.tuningCents) >= 8) this.setTuning(estimate);
  }

  /**
   * L'accordatura dello strumento si impara dalle note sentite: molti pianoforti di casa sono
   * calanti di 10–40 centesimi, e con la tolleranza centrata male si perderebbero note.
   * Contano solo le note della zona centrale, viste con una finestra abbastanza lunga.
   */
  private learnTuning(midi: number, ev: Evidence, length: number): void {
    if (!this.autoTuning || midi < 45 || midi > 88 || ev.lowMatched < 2 || length < this.ns * 2) return;
    this.tuningSamples.push(ev.cents + this.tuningCents);
    if (this.tuningSamples.length > 24) this.tuningSamples.shift();
    if (this.tuningSamples.length < 6 || this.tuningSamples.length % 3 !== 0) return;
    const sorted = [...this.tuningSamples].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    const next = Math.max(-50, Math.min(50, Math.round(median)));
    if (Math.abs(next - this.tuningCents) >= 3) this.setTuning(next);
  }

  /**
   * Di quanto può cambiare, per un pianoforte vero, l'altezza stimata di una nota tra una finestra
   * e la successiva (99 casi su 100, misurato sulle esecuzioni di prova): dipende da quanto era
   * corta la finestra precedente e da quanto è grave la nota.
   */
  private usualDrift(midi: number, previousLength: number): number {
    return Math.max(2.5, (1731 * 0.1 * (this.sampleRate / previousLength)) / Math.max(100, midiToHz(midi, this.tuningCents)));
  }

  /** Segna come attribuite a una nota tutte le righe sulle sue armoniche, anche quelle più alte di quelle usate per riconoscerla. */
  private claim(midi: number, peaks: Peak[], taken: Uint8Array): void {
    const f0 = midiToHz(midi, this.tuningCents);
    const b = typicalInharmonicity(midi) * 3;
    for (let i = 0; i < peaks.length; i++) {
      if (taken[i]) continue;
      const h = Math.round(peaks[i].f / f0);
      if (h < 1) continue;
      const cents = (1200 * Math.log(peaks[i].f / (f0 * h))) / LN2;
      const stretch = (1200 * Math.log(Math.sqrt(1 + b * h * h))) / LN2;
      if (cents >= -TOLERANCE_CENTS && cents <= Math.min(90, stretch) + TOLERANCE_CENTS) taken[i] = 1;
    }
  }

  private evaluate(onset: PendingOnset, length: number, events: MicEvent[]): void {
    const peaks = this.peaks(onset, length);
    if (peaks.length === 0) return;
    let total = 0;
    for (const p of peaks) if (p.ratio >= NEW_RATIO) total += p.nov;
    const resolution = this.sampleRate / length;
    this.resolution = resolution;
    this.clicked = onset.maskTones !== null;
    const hints = this.hints;
    if (this.trace) {
      const top = [...peaks].sort((a, b) => b.nov - a.nov).slice(0, 10);
      this.trace(`@${(onset.sample / this.sampleRate).toFixed(3)} L${length} righe ${peaks.length} nuove ${total.toExponential(2)} | ${top.map((p) => `${p.f.toFixed(0)}:${p.nov.toExponential(1)}x${p.ratio.toFixed(1)}s${p.snr.toFixed(0)}`).join(' ')}`);
    }
    // Un attacco molto più debole delle note appena sentite è la coda di qualcos'altro, non una nota.
    if (total < this.loudest * 0.015) return;
    if (length === this.ns * 4 && onset.maskTones === null) this.learnGrid(peaks);

    // Sentinella: qualunque cosa stia suonando, se la sua altezza scivola da una finestra all'altra
    // (o passa al semitono accanto) è una voce o qualcosa che le somiglia. Per un paio di secondi
    // ogni nota dovrà dare prove più lunghe prima di essere creduta.
    const lead = this.blindBest(peaks, total, null, resolution);
    if (lead) {
      const before = onset.watch;
      if (before && before.length >= this.ns * 3 && onset.maskTones === null) {
        const moved = before.midi === lead.midi ? Math.abs(lead.cents - before.cents) > Math.max(8, this.usualDrift(lead.midi, before.length) * 2.2) : Math.abs(before.midi - lead.midi) <= 2;
        if (moved) this.waryUntil = Math.max(this.waryUntil, onset.sample + this.sampleRate * WARY_SECONDS);
      }
      onset.watch = { midi: lead.midi, cents: lead.cents, length };
    }

    const emit = (midi: number, strength: number, expected: boolean) => {
      if (onset.emitted.has(midi)) return;
      onset.emitted.add(midi);
      const lastAt = this.lastEmit.get(midi);
      if (lastAt !== undefined && onset.sample - lastAt < this.sampleRate * 0.11) return;
      this.lastEmit.set(midi, onset.sample);
      this.loudest = Math.max(this.loudest * 0.97, strength);
      const rel = Math.max(0.03, Math.min(1, strength / this.loudest));
      const velocity = Math.max(1, Math.min(127, Math.round(100 + 22 * Math.log2(rel))));
      if (this.active.has(midi)) events.push({ type: 'noteOff', midi, sample: onset.sample });
      this.active.set(midi, { midi, since: onset.sample, peak: 0, low: 0 });
      events.push({ type: 'noteOn', midi, velocity, sample: onset.sample, expected });
    };

    /**
     * Una nota si comunica solo dopo che ha retto in più valutazioni, e solo se dall'una all'altra
     * non è cresciuta troppo né ha cambiato altezza: una corda percossa dà subito il massimo e
     * resta intonata, una voce continua a crescere e a scivolare. Quando si è appena sentito
     * qualcosa che scivola (qualcuno sta parlando) si chiede la prudenza massima per un paio di secondi.
     */
    const wary = onset.sample < this.waryUntil;
    const confirmed = (key: number, strength: number, cents: number, wanted: Policy): boolean => {
      // Con una voce nei paraggi, o (per le note non attese) mentre suona il metronomo, serve più prudenza.
      const careful = wanted !== this.policies.any && (wary || (this.clicked && wanted === this.policies.blind));
      const policy = careful ? this.policies.wrong : wanted;
      const seen = onset.seen.get(key);
      if (!seen) {
        onset.seen.set(key, { count: 1, strength, cents, length });
        return false;
      }
      const growth = strength / Math.max(1e-12, seen.strength);
      const usual = key >= 21 ? this.usualDrift(key, seen.length) : 1e9;
      const drift = Math.abs(cents - seen.cents);
      if (this.trace) this.trace(`@${(onset.sample / this.sampleRate).toFixed(3)} L${length} CONFERMA ${key} n.${seen.count + 1} crescita ${growth.toFixed(3)} deriva ${drift.toFixed(1)} (solita ${usual.toFixed(1)})${wary ? ' (prudenza)' : ''}`);
      // Un suono che scivola d'altezza o che si gonfia dopo l'attacco non è una corda percossa:
      // per questo attacco la nota è esclusa, e per qualche secondo si sta in guardia.
      // Durante un clic del metronomo l'attacco registrato può essere quello del clic: la nota suonata
      // un attimo dopo entra pian piano nella finestra, sembra crescere e la sua altezza si stima
      // peggio. Lì crescita e scivolamento non si giudicano, e sull'altezza si è più larghi.
      const clicked = onset.maskTones !== null;
      const sliding = !clicked && seen.length >= this.ns * 3 && drift > Math.max(8, usual * 2.2);
      if (sliding || (!clicked && growth > SWELL && seen.length >= this.ns * 3)) {
        if (key >= 21) this.waryUntil = Math.max(this.waryUntil, onset.sample + this.sampleRate * WARY_SECONDS);
        seen.count = -99;
        return false;
      }
      // Le note acutissime hanno una sola armonica utile, come un «bip»: almeno devono durare.
      const lasting = key < HIGH_FROM || wanted === this.policies.expected || growth >= 0.72;
      const steady = lasting && (clicked || growth <= policy.growth) && drift <= usual * policy.drift * (clicked ? 2.5 : 1);
      // Il confronto successivo parte da qui: la stima più recente è la più precisa.
      seen.count = steady ? seen.count + 1 : Math.min(seen.count, 1);
      seen.strength = strength;
      seen.cents = cents;
      seen.length = length;
      return steady && seen.count >= policy.sightings && length >= policy.minWindow * this.ns;
    };

    if (hints?.any) {
      // Solo ritmo: basta un attacco con qualche riga nuova ben sopra il rumore (anche un battito di mani).
      if (onset.emitted.size === 0) {
        let strong = 0;
        for (const p of peaks) if (p.ratio >= NEW_RATIO && p.snr >= 6) strong++;
        let loudestPeak = 0;
        for (const p of peaks) if (p.nov > loudestPeak) loudestPeak = p.nov;
        if (strong >= 3 && confirmed(ANY_KEY, loudestPeak, 0, this.policies.any)) {
          const best = this.blindBest(peaks, total, null, resolution);
          emit(best ? best.midi : 60, total, true);
        }
      }
      return;
    }

    // Le armoniche delle note sentite un attimo fa (anche da questo stesso attacco) hanno già un padrone.
    // Più sotto si fa un'eccezione per le note attese insieme nello stesso accordo; se invece nel
    // frattempo le attese sono cambiate (il passo è andato avanti), ogni riga resta di chi l'ha avuta.
    const taken = new Uint8Array(peaks.length);
    const sameStep = onset.version === this.hintsVersion;
    const recent: Array<[number, number]> = [];
    for (const [midi, at] of this.lastEmit) {
      if (onset.sample - at < this.sampleRate * 0.15 && onset.sample >= at) {
        recent.push([midi, at]);
        this.claim(midi, peaks, taken);
      }
    }
    const justHeard = recent.length > 0;

    const expected = hints ? hints.midis.filter((m) => m >= 21 && m <= 108) : [];
    if (expected.length > 0) {
      let acceptedAny = false;
      const set = new Set(expected);
      // Note da suonare insieme a ciascuna: solo tra loro si possono «prestare» le armoniche.
      const matesOf = (midi: number): Set<number> => {
        const mates = new Set<number>();
        for (const chord of hints!.chords) if (chord.includes(midi)) for (const m of chord) if (m !== midi) mates.add(m);
        return mates;
      };
      for (const midi of expected) {
        if (onset.emitted.has(midi)) {
          acceptedAny = true;
          continue;
        }
        if (midiToHz(midi, this.tuningCents) < resolution * 2) continue;
        const mates = matesOf(midi);
        // Righe già attribuite: tutte, tranne quelle che questo stesso attacco ha dato a un compagno
        // d'accordo (un Sol e il Re una dodicesima sopra, suonati insieme, hanno armoniche in comune).
        let mask = taken;
        if (sameStep && mates.size > 0) {
          mask = new Uint8Array(peaks.length);
          for (const [other, at] of recent) if (!(at === onset.sample && mates.has(other))) this.claim(other, peaks, mask);
        }
        // Nota attesa: basta una crescita più piccola (una nota ribattuta parte da un suono non ancora spento).
        const ev = this.evidence(midi, peaks, EXPECTED_RATIO, mask);
        // Se la nota sta già risuonando molte sue armoniche non crescono: bastano meno prove.
        const again = this.active.has(midi) && ev.held >= 2;
        if (this.trace) this.trace(`@${(onset.sample / this.sampleRate).toFixed(3)} L${length} ATTESA ${midi}${again ? ' (risuona)' : ''} trovate ${ev.matched}/${ev.predicted} di ${ev.windows} nette ${ev.strong} basse ${ev.lowMatched}/${ev.lowPredicted} completa ${ev.completeness.toFixed(2)} dispari ${ev.odd.toExponential(1)}/${ev.oddSeen} pari ${ev.even.toExponential(1)} spiega ${((100 * ev.explained) / Math.max(1e-12, total)).toFixed(0)}%${ev.rootMissing ? ' SENZA FONDAMENTALE' : ''}${ev.bottomMissing ? ' SENZA BASSE' : ''}`);
        if (!this.solid(ev, again ? 0.3 : 0.45, again) || ev.explained < total * 0.04) continue;
        // Una nota più grave che contiene le stesse armoniche (ottava, dodicesima, due ottave sotto):
        // la tradiscono le armoniche che stanno in mezzo, che né questa nota né i suoi compagni possiedono.
        let dominated = false;
        const family = [midi, ...mates];
        for (const down of [12, 19, 24]) {
          const lower = midi - down;
          if (lower < 21 || mates.has(lower)) continue;
          const own = this.evidence(lower, peaks, NEW_RATIO, null, family);
          if (own.predicted >= 2 && own.matched >= 2 && own.matched * 2 >= own.predicted && own.explained >= ev.explained * 0.15) {
            dominated = true;
            break;
          }
        }
        if (dominated) continue;
        // Anche prima della conferma la nota «c'è»: non si va a cercare un'altra nota al suo posto.
        acceptedAny = true;
        if (confirmed(midi, ev.top, ev.cents, this.policies.expected)) {
          emit(midi, ev.explained, true);
          this.learnTuning(midi, ev, length);
        }
      }
      // L'ottava sopra di una nota appena accettata, se va suonata insieme a lei, non si può
      // verificare da sola: le si crede.
      for (const midi of expected) {
        if (onset.emitted.has(midi) && !onset.emitted.has(midi + 12) && matesOf(midi).has(midi + 12)) {
          const upper = this.evidence(midi + 12, peaks, EXPECTED_RATIO, null);
          const lower = this.evidence(midi, peaks, EXPECTED_RATIO, null);
          // Se le armoniche pari della nota bassa (quelle in comune) sono molto più deboli delle
          // dispari, la nota alta non c'è; altrimenti non lo si può sapere e la si dà per buona.
          if (upper.matched >= Math.min(2, upper.predicted) && lower.even >= lower.odd * OCTAVE_EVEN_SHARE) emit(midi + 12, upper.explained, true);
        }
      }
      if (acceptedAny) {
        onset.lastWrong = null;
        return;
      }
      // Nessuna delle note attese. Un'altra nota si segnala solo se è decisa, ricca di armoniche,
      // con armoniche sue che le note attese non hanno, e chiara in due valutazioni di fila.
      let wrong: number | null = null;
      const first = !justHeard && total >= this.loudest * 0.08 ? this.blindBest(peaks, total, taken, resolution) : null;
      if (first && !set.has(first.midi) && first.predicted >= 3 && first.completeness >= 0.75 && first.strong >= 3 && first.lowMatched >= Math.min(3, first.lowPredicted) && first.explained >= total * 0.5) {
        const own = this.evidence(first.midi, peaks, NEW_RATIO, null, expected);
        if (own.predicted > 0 && own.matched >= Math.min(2, own.predicted)) wrong = first.midi;
      }
      if (wrong !== null && confirmed(wrong, first!.top, first!.cents, this.policies.wrong) && onset.lastWrong === wrong) emit(wrong, first!.explained, false);
      onset.lastWrong = wrong;
      return;
    }

    // Riconoscimento «al buio».
    const first = this.blindBest(peaks, total, taken, resolution);
    if (this.trace && first) this.trace(`@${(onset.sample / this.sampleRate).toFixed(3)} L${length} VINCE ${first.midi} spiega ${first.explained.toExponential(2)} (${((100 * first.explained) / total).toFixed(0)}%) completa ${first.completeness.toFixed(2)} trovate ${first.matched}/${first.predicted} nette ${first.strong} cent ${first.cents.toFixed(1)}`);
    if (!first) {
      onset.lastBlind = null;
      return;
    }
    if (confirmed(first.midi, first.top, first.cents, this.policies.blind) && onset.lastBlind === first.midi) {
      emit(first.midi, first.explained, false);
      this.learnTuning(first.midi, first, length);
      // Altre note dello stesso attacco: solo se hanno armoniche basse tutte loro.
      this.claim(first.midi, peaks, taken);
      for (let extra = 0; extra < 3; extra++) {
        const more = this.blindBest(peaks, 0, taken, resolution);
        if (!more || more.completeness < 0.7 || more.lowPredicted < 2 || more.lowMatched < Math.min(3, more.lowPredicted) || more.explained < total * 0.08 || more.score < first.score * 0.15) break;
        emit(more.midi, more.explained, false);
        this.claim(more.midi, peaks, taken);
      }
    }
    onset.lastBlind = first.midi;
  }

  /** La nota che spiega meglio le righe nuove non ancora attribuite. */
  private blindBest(peaks: Peak[], total: number, taken: Uint8Array | null, resolution: number): Evidence | null {
    let best: Evidence | null = null;
    for (let midi = this.lowest; midi <= this.highest; midi++) {
      // Armoniche più fitte di quanto la finestra sappia separare: si aspetta una finestra più lunga.
      if (midiToHz(midi, this.tuningCents) < resolution * 3) continue;
      let ev = this.evidence(midi, peaks, NEW_RATIO, taken);
      // Una nota che sta ancora risuonando può essere stata ribattuta: le sue righe crescono meno del doppio.
      let again = false;
      if (this.active.has(midi) && !this.clicked) {
        const struck = this.evidence(midi, peaks, EXPECTED_RATIO, taken);
        if (struck.held >= 2 && struck.matched >= 3 && struck.score > ev.score) {
          ev = struck;
          again = true;
        }
      }
      if (!this.solid(ev, 0.55, again)) continue;
      if (ev.explained < total * 0.35) continue;
      // Senza indicazioni la fondamentale deve esserci (dove un microfono la sente): un accordo
      // maggiore ha le stesse righe di una nota più grave a cui manchi proprio quella.
      if (ev.rootAbsent) continue;
      // Poche armoniche utili (note molto acute): devono essere tutte nette e dominare l'attacco.
      if (ev.predicted <= 2 && (ev.strong < ev.predicted || ev.explained < total * 0.6)) continue;
      // Una nota più grave dell'estensione (lì non si cercano note) che contiene le stesse
      // armoniche e in più ne ha di sue: è lei che è stata suonata, non questa.
      let below = false;
      for (const down of [12, 19, 24]) {
        const lower = midi - down;
        if (lower >= this.lowest || lower < 21) continue;
        const own = this.evidence(lower, peaks, NEW_RATIO, taken, [midi]);
        if (own.predicted >= 2 && own.matched >= 2 && own.matched * 2 >= own.predicted && own.explained >= ev.explained * 0.15) below = true;
      }
      if (below) continue;
      // Note molto gravi: le armoniche sono così fitte che un colpo sordo ne imita qualcuna.
      // Una corda vera ne ha tante, e nette.
      if (midi < 36 && (ev.strong < 5 || ev.completeness < 0.7)) continue;
      if (!best || ev.score > best.score) best = ev;
    }
    return best;
  }

  // ---- fine delle note -------------------------------------------------------

  private trackActive(mag: Float32Array, binHz: number, end: number, events: MicEvent[]): void {
    if (this.active.size === 0) return;
    for (const note of [...this.active.values()]) {
      const f0 = midiToHz(note.midi, this.tuningCents);
      let level = 0;
      for (let h = 1; h <= 4; h++) {
        const k = Math.round((f0 * h) / binHz);
        if (k < 1 || k >= mag.length - 1) break;
        level += Math.max(mag[k - 1], mag[k], mag[k + 1]);
      }
      const age = end - note.since;
      if (level > note.peak) note.peak = level;
      const quiet = level < Math.max(note.peak * 0.12, this.ambientS * 6);
      note.low = quiet ? note.low + 1 : 0;
      if ((age > this.sampleRate * 0.15 && note.low >= 3) || age > this.sampleRate * 8) {
        this.active.delete(note.midi);
        events.push({ type: 'noteOff', midi: note.midi, sample: end });
      }
    }
  }
}

/** Una riga molto più debole di una vicina è un lobo laterale della finestra, non un suono. */
function isEcho(mine: number, other: number, distance: number): boolean {
  if (other <= mine) return false;
  const ratio = other / mine;
  return (distance <= 3.5 && ratio >= 18) || (distance <= 6.5 && ratio >= 50) || (distance <= 12.5 && ratio >= 150);
}
