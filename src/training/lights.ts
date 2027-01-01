import type { Hand } from '../music/model';
import { foldMap, octaveShift } from '../instruments/fit';
import type { KeyRange } from '../music/range';
import { tr } from '../i18n';
import { rng } from './random';

/**
 * «Percorso con le luci»: la striscia LED come le rotelle della bicicletta.
 *
 * Una luce sopra il tasto toglie la fatica di cercare, ma se resta sempre accesa si impara a
 * inseguirla e non a suonare. Perciò ogni tappa la fa sparire un po': prima subito, poi in ritardo,
 * poi solo come promemoria, infine mai. L'app conta le note trovate PRIMA della luce: è quella la
 * misura di ciò che si è imparato.
 *
 * Qui stanno le tappe e la logica, senza interfaccia. Tutto funziona anche senza striscia: le
 * stesse luci si vedono sullo schermo.
 */

export type LightMode =
  /** La luce è accesa da subito. */
  | 'on'
  /** La luce arriva dopo un'attesa che si allunga quando si indovina prima. */
  | 'fade'
  /** La luce mostra, si spegne, e si rifà a memoria. */
  | 'recall'
  /** Nessuna luce finché non si sbaglia due volte (le prove di teoria). */
  | 'ask';

/** Come viene chiesta la nota: con la luce stessa, con il nome, sul pentagramma. */
export type Cue = 'light' | 'name' | 'staff';

export interface LightKey {
  midi: number;
  hand: Hand;
  /** La nota com'è scritta, se sulla tastiera di chi studia si suona in un'altra ottava. */
  written?: number;
}
/** Un giro: note in fila, oppure tutte insieme (un accordo). */
export interface LightRound {
  keys: LightKey[];
  together?: boolean;
  /** Nome della forma (un accordo, una scala). */
  title?: string;
}

export type LightExercise = { id: string; title: string; goal: string } & (
  | { kind: 'drill'; mode: LightMode; cue: Cue; silent?: boolean; rounds: (seed: number, range: KeyRange) => LightRound[] }
  | { kind: 'beat'; bpm: number; keys: LightKey[] }
  | { kind: 'piece'; pieceId: string; lights: PieceLights; hands: 'R' | 'both' }
);

/** Quando si accende la luce mentre si suona un brano. */
export type PieceLights = 'all' | 'bars' | 'stuck' | 'none';

export interface LightUnit {
  id: string;
  title: string;
  /** Che cosa si impara. */
  text: string;
  /** Che cosa fa la luce in questa tappa, e perché. */
  light: string;
  exercises: LightExercise[];
}

const R = (...midis: number[]): LightKey[] => midis.map((midi) => ({ midi, hand: 'R' }));
const L = (...midis: number[]): LightKey[] => midis.map((midi) => ({ midi, hand: 'L' }));

/** Sequenza a caso da un gruppo di tasti: prima passa da tutti, mai due volte di fila lo stesso. */
export function shuffled(pool: LightKey[], count: number, seed: number): LightKey[] {
  const r = rng(seed);
  const out: LightKey[] = [];
  let bag: LightKey[] = [];
  while (out.length < count) {
    if (bag.length === 0) bag = [...pool];
    let i = Math.floor(r() * bag.length);
    if (bag.length > 1 && bag[i].midi === out[out.length - 1]?.midi) i = (i + 1) % bag.length;
    out.push(bag.splice(i, 1)[0]);
    if (bag.length === 1 && pool.length > 1 && bag[0].midi === out[out.length - 1].midi) bag = [...pool];
  }
  return out;
}

const singles = (pool: LightKey[], count: number) => (seed: number, range: KeyRange): LightRound[] => {
  const fits = pool.filter((k) => k.midi >= range.lowest && k.midi <= range.highest);
  return shuffled(fits.length ? fits : pool, count, seed).map((k) => ({ keys: [k] }));
};
/** Frasi da ricordare: passi e piccoli salti dentro la posizione della mano. */
const phrases = (pool: LightKey[], lengths: number[]) => (seed: number): LightRound[] => {
  const r = rng(seed);
  return lengths.map((n) => {
    let i = Math.floor(r() * pool.length);
    const keys = [pool[i]];
    while (keys.length < n) {
      const move = [-2, -1, 1, 2][Math.floor(r() * 4)];
      const next = i + move;
      if (next < 0 || next >= pool.length) continue;
      i = next;
      keys.push(pool[i]);
    }
    return { keys };
  });
};
const chords = (list: Array<[string, LightKey[]]>, times = 1) => (): LightRound[] =>
  Array.from({ length: times }, () => list.map(([title, keys]) => ({ title, keys, together: true }))).flat();

const C5R = R(60, 62, 64, 65, 67);
const C5L = L(48, 50, 52, 53, 55);
const OCTAVE = R(60, 62, 64, 65, 67, 69, 71, 72);
const MAJOR: Array<[string, LightKey[]]> = [
  [tr('Accordo di Do'), R(60, 64, 67)],
  [tr('Accordo di Fa'), R(60, 65, 69)],
  [tr('Accordo di Sol'), R(59, 62, 67)],
];
const MINOR: Array<[string, LightKey[]]> = [
  [tr('Accordo di La minore'), R(57, 60, 64)],
  [tr('Accordo di Re minore'), R(62, 65, 69)],
  [tr('Accordo di Mi minore'), R(59, 64, 67)],
];

export const LIGHT_UNITS: LightUnit[] = [
  {
    id: 'luce',
    title: tr('La luce indica il tasto'),
    text: tr('Impari a passare dalla luce al dito senza esitare, e a riconoscere la disposizione dei tasti.'),
    light: tr('Accesa da subito. Con la striscia montata tieni gli occhi sui tasti: lo schermo non serve.'),
    exercises: [
      { id: 'luce-1', title: tr('Cinque tasti, mano destra'), goal: tr('Un dito per tasto, dal pollice sul Do centrale. Premi il tasto sotto la luce.'), kind: 'drill', mode: 'on', cue: 'light', rounds: singles(C5R, 12) },
      { id: 'luce-2', title: tr('Tutti i Do'), goal: tr('La luce salta da un Do all’altro: guarda che ognuno sta a sinistra di due tasti neri.'), kind: 'drill', mode: 'on', cue: 'light', rounds: singles(R(36, 48, 60, 72, 84), 10) },
      { id: 'luce-3', title: tr('Cinque tasti, mano sinistra'), goal: tr('Mignolo sul Do sotto quello centrale, pollice sul Sol. Le luci arancio sono della sinistra.'), kind: 'drill', mode: 'on', cue: 'light', rounds: singles(C5L, 12) },
    ],
  },
  {
    id: 'mani',
    title: tr('Blu e arancio: due mani'),
    text: tr('Impari ad alternare le mani e a farle suonare insieme.'),
    light: tr('Il colore dice la mano: blu la destra, arancio la sinistra. La luce tenue avverte della nota che viene dopo.'),
    exercises: [
      { id: 'mani-1', title: tr('Una mano risponde all’altra'), goal: tr('Appoggia tutte e due le mani e muovi solo quella del colore giusto.'), kind: 'drill', mode: 'on', cue: 'light', rounds: singles([...C5L, ...C5R], 16) },
      {
        id: 'mani-2', title: tr('Insieme, con lo stesso nome'), goal: tr('Due luci insieme: premi i due tasti nello stesso momento.'), kind: 'drill', mode: 'on', cue: 'light',
        rounds: () => [0, 2, 4, 5, 7, 5, 4, 2, 0].map((n) => ({ keys: [...L(48 + n), ...R(60 + n)], together: true })),
      },
      {
        id: 'mani-3', title: tr('Insieme, in direzioni opposte'), goal: tr('Le mani partono vicine e si allontanano: le dita sono le stesse, allo specchio.'), kind: 'drill', mode: 'on', cue: 'light',
        rounds: () => [0, 1, 2, 3, 4, 3, 2, 1, 0].map((i) => ({ keys: [...L([55, 53, 52, 50, 48][i]), ...R([60, 62, 64, 65, 67][i])], together: true })),
      },
    ],
  },
  {
    id: 'attesa',
    title: tr('La luce aspetta'),
    text: tr('Impari i nomi dei tasti: l’app dice la nota, tu la cerchi, la luce conferma.'),
    light: tr('Arriva in ritardo. Ogni volta che trovi il tasto da solo aspetta un po’ di più; se sbagli, torna prima.'),
    exercises: [
      { id: 'attesa-1', title: tr('Da Do a Sol'), goal: tr('Prova a trovare il tasto prima che si accenda.'), kind: 'drill', mode: 'fade', cue: 'name', rounds: singles(C5R, 14) },
      { id: 'attesa-2', title: tr('Tutta l’ottava'), goal: tr('Da Do a Do: usa i gruppi di tasti neri come riferimento.'), kind: 'drill', mode: 'fade', cue: 'name', rounds: singles(OCTAVE, 16) },
      { id: 'attesa-3', title: tr('La mano sinistra'), goal: tr('Gli stessi nomi, più a sinistra.'), kind: 'drill', mode: 'fade', cue: 'name', rounds: singles(C5L, 14) },
    ],
  },
  {
    id: 'memoria',
    title: tr('Ricorda le luci'),
    text: tr('Impari a tenere a mente una frase e a suonarla tutta di fila, invece di una nota alla volta.'),
    light: tr('Mostra la frase una volta sola, poi si spegne. Se ti perdi, riaccende la nota che manca.'),
    exercises: [
      { id: 'memoria-1', title: tr('Frasi di tre note'), goal: tr('Guarda e ascolta fino alla fine, poi suona.'), kind: 'drill', mode: 'recall', cue: 'light', rounds: phrases(C5R, [3, 3, 3, 3]) },
      { id: 'memoria-2', title: tr('Frasi che si allungano'), goal: tr('Da tre a cinque note: pensa al disegno, non alle singole luci.'), kind: 'drill', mode: 'recall', cue: 'light', rounds: phrases(C5R, [3, 4, 4, 5]) },
      { id: 'memoria-3', title: tr('Solo luci, senza suono'), goal: tr('Immagina il suono mentre guardi: lo sentirai quando suoni tu.'), kind: 'drill', mode: 'recall', cue: 'light', silent: true, rounds: phrases(C5R, [3, 4, 4, 5]) },
    ],
  },
  {
    id: 'spartito',
    title: tr('Dallo spartito al tasto'),
    text: tr('Impari a leggere: la nota sta sul pentagramma, la luce serve solo da conferma.'),
    light: tr('In ritardo, come nella terza tappa. Leggi, scegli, premi: se la luce arriva prima di te, era una nota da ripassare.'),
    exercises: [
      { id: 'spartito-1', title: tr('Chiave di violino, da Do a Sol'), goal: tr('Il Do centrale ha il suo taglietto sotto il pentagramma.'), kind: 'drill', mode: 'fade', cue: 'staff', rounds: singles(C5R, 14) },
      { id: 'spartito-2', title: tr('Chiave di basso, da Do a Sol'), goal: tr('I due puntini della chiave stanno intorno alla riga del Fa.'), kind: 'drill', mode: 'fade', cue: 'staff', rounds: singles(C5L, 14) },
      { id: 'spartito-3', title: tr('Le due chiavi mescolate'), goal: tr('Prima guarda la chiave, poi la nota.'), kind: 'drill', mode: 'fade', cue: 'staff', rounds: singles([...L(48, 50, 52, 53, 55, 57, 59), ...OCTAVE], 18) },
    ],
  },
  {
    id: 'forme',
    title: tr('Le forme: accordi e scale'),
    text: tr('Impari a vedere un accordo o una scala come un disegno unico sulla tastiera.'),
    light: tr('Accende tutta la forma insieme: è ciò che uno spartito non può mostrare. Poi si spegne e la rifai tu.'),
    exercises: [
      { id: 'forme-1', title: tr('Do, Fa e Sol'), goal: tr('Premi insieme i tre tasti accesi. Da un accordo all’altro muovi solo le dita che servono.'), kind: 'drill', mode: 'on', cue: 'light', rounds: chords(MAJOR, 2) },
      { id: 'forme-2', title: tr('Gli stessi accordi, a memoria'), goal: tr('Guarda la forma finché è accesa, poi suonala al buio.'), kind: 'drill', mode: 'recall', cue: 'light', rounds: chords(MAJOR, 2) },
      {
        id: 'forme-3', title: tr('La scala di Do'), goal: tr('Dopo il Mi il pollice passa sotto: la scala resta accesa finché non hai suonato ogni tasto.'), kind: 'drill', mode: 'on', cue: 'light',
        rounds: () => [{ title: tr('Salendo'), keys: OCTAVE }, { title: tr('Scendendo'), keys: [...OCTAVE].reverse() }],
      },
      { id: 'forme-4', title: tr('Tre accordi minori, a memoria'), goal: tr('La minore, Re minore e Mi minore: tutti tasti bianchi, ognuno con la sua forma.'), kind: 'drill', mode: 'recall', cue: 'light', rounds: chords(MINOR, 2) },
    ],
  },
  {
    id: 'tempo',
    title: tr('La luce a tempo'),
    text: tr('Impari ad arrivare puntuale: non si insegue la luce, le si va incontro.'),
    light: tr('Due luci si avvicinano al tasto e si uniscono proprio sul battito. Nel secondo giro la luce si accende solo sul battito; nel terzo il tempo lo tieni tu.'),
    exercises: [
      { id: 'tempo-1', title: tr('Un tasto per battito'), goal: tr('Premi quando le due luci si toccano.'), kind: 'beat', bpm: 60, keys: R(60, 62, 64, 65, 67, 65, 64, 62) },
      { id: 'tempo-2', title: tr('Più svelto'), goal: tr('Prepara il dito mentre le luci arrivano.'), kind: 'beat', bpm: 80, keys: R(60, 64, 62, 65, 64, 67, 65, 62) },
      { id: 'tempo-3', title: tr('Le due mani a turno'), goal: tr('Il colore ti dice in anticipo quale mano si muove.'), kind: 'beat', bpm: 66, keys: [...L(48), ...R(60), ...L(52), ...R(64), ...L(55), ...R(67), ...L(52), ...R(64)] },
    ],
  },
  {
    id: 'brano',
    title: tr('Un brano, dalla luce al buio'),
    text: tr('Impari un brano vero togliendo la luce un gradino alla volta.'),
    light: tr('Tutte le note, poi solo la prima di ogni battuta, poi solo se ti fermi, infine nessuna.'),
    exercises: [
      { id: 'brano-1', title: tr('Con tutte le luci'), goal: tr('Trova le note con calma: l’app ti aspetta.'), kind: 'piece', pieceId: 'base/inno-alla-gioia', lights: 'all', hands: 'R' },
      { id: 'brano-2', title: tr('Una luce per battuta'), goal: tr('La luce ti dà l’appiglio, il resto lo leggi o lo ricordi.'), kind: 'piece', pieceId: 'base/inno-alla-gioia', lights: 'bars', hands: 'R' },
      { id: 'brano-3', title: tr('La luce solo se ti fermi'), goal: tr('Si accende dopo tre secondi di attesa: prova a non farla mai accendere.'), kind: 'piece', pieceId: 'base/inno-alla-gioia', lights: 'stuck', hands: 'R' },
      { id: 'brano-4', title: tr('Al buio'), goal: tr('La striscia resta spenta: il brano adesso è tuo.'), kind: 'piece', pieceId: 'base/inno-alla-gioia', lights: 'none', hands: 'R' },
    ],
  },
];

/** Le stesse idee per i bambini, dentro gli otto tasti grandi. */
export interface KidLight {
  id: string;
  title: string;
  say: string;
  mode: LightMode;
  rounds: (seed: number) => LightRound[];
  cue: Cue;
}
const plain = (pool: LightKey[], n: number) => (seed: number) => shuffled(pool, n, seed).map((k) => ({ keys: [k] }));
export const KID_LIGHTS: KidLight[] = [
  { id: 'k-luce-1', title: tr('Acchiappa la luce'), say: tr('Una lucina si accende: premi il tasto lì sotto!'), mode: 'on', cue: 'light', rounds: plain(C5R, 8) },
  { id: 'k-luce-2', title: tr('La luce salterina'), say: tr('La lucina adesso salta lontano. Prendila!'), mode: 'on', cue: 'light', rounds: plain(OCTAVE, 10) },
  { id: 'k-attesa-1', title: tr('La luce dormigliona'), say: tr('La lucina dorme ancora. Trova il tasto prima che si svegli!'), mode: 'fade', cue: 'name', rounds: plain(R(60, 62, 64), 8) },
  { id: 'k-attesa-2', title: tr('Più veloce della luce'), say: tr('Cinque note, e la lucina è sempre più pigra.'), mode: 'fade', cue: 'name', rounds: plain(C5R, 10) },
  { id: 'k-memoria-1', title: tr('Due lucine'), say: tr('Guarda le lucine, poi rifalle tu!'), mode: 'recall', cue: 'light', rounds: phrases(R(60, 62, 64), [2, 2, 2]) },
  { id: 'k-memoria-2', title: tr('Tre lucine'), say: tr('Adesso le lucine sono tre. Guardale bene!'), mode: 'recall', cue: 'light', rounds: phrases(C5R, [3, 3, 3]) },
];

/* ---- stelle e percorso ---- */

export type LightStars = 1 | 2 | 3;
export type LightProgress = Record<string, number>;
export const ALL_LIGHTS = LIGHT_UNITS.flatMap((u) => u.exercises);

/** Il primo esercizio non ancora riuscito (due stelle o più). */
export function nextLight(done: LightProgress | undefined): LightExercise | null {
  return ALL_LIGHTS.find((e) => (done?.[e.id] ?? 0) < 2) ?? null;
}
export const lightsPassed = (done: LightProgress | undefined): number => ALL_LIGHTS.filter((e) => (done?.[e.id] ?? 0) >= 2).length;

export interface LightOutcome {
  asked: number;
  /** Giuste al primo colpo; con la luce in ritardo, solo se trovate prima che si accendesse. */
  alone: number;
}
export function lightStars(o: LightOutcome): LightStars {
  const share = o.asked ? o.alone / o.asked : 0;
  return share >= 0.85 ? 3 : share >= 0.6 ? 2 : 1;
}

/* ---- esercizi: la luce, l'attesa, la memoria ---- */

/** Attese della luce, in millisecondi. Si sale trovando la nota da soli, si scende sbagliando. */
export const FADE_STEPS = [600, 1200, 2000, 3200, 5000];
const SHOW_MS = 620;
const SHOW_GAP_MS = 180;
const SHAPE_MS = 2600;
const RECALL_HELP_MS = 6000;
const CHORD_MS = 1200;
const OK_MS = 650;
const WRONG_MS = 500;

export type DrillPhase = 'show' | 'ask' | 'ok' | 'done';
export interface DrillView {
  phase: DrillPhase;
  round: number;
  rounds: number;
  /** Tasti accesi adesso. */
  lit: LightKey[];
  /** Luce tenue: la nota dopo. */
  next: LightKey[];
  /** Già suonati in questo giro. */
  played: number[];
  wrong: number | null;
  /** La luce ha dovuto aiutare in questo giro. */
  helped: boolean;
  /** Quanto aspetta la luce, da 0 a 4 (solo con la luce in ritardo). */
  wait: number;
  outcome: LightOutcome;
}

export interface DrillOptions {
  /** Vale la stessa nota in qualunque ottava (giochi dei bambini, richieste per nome). */
  anyOctave?: boolean;
  /** Tempo per completare un accordo: con il mouse un tasto alla volta ne serve di più. */
  chordMs?: number;
  /** Ritardo con cui arrivano le note (microfono): la luce aspetta altrettanto in più. */
  lagMs?: number;
}

/**
 * Un esercizio in corso. Non ha orologio proprio: riceve le note e il tempo, così si prova nei
 * test senza aspettare. `tick` va chiamato spesso mentre è a schermo.
 */
export class LightDrill {
  private round = 0;
  private phase: DrillPhase;
  private since: number;
  private at = 0;
  private played: number[] = [];
  private chordSince = 0;
  private wrong: { midi: number; until: number } | null = null;
  private errors = 0;
  private helped = false;
  private wait = 0;
  private streak = 0;
  private alone = 0;

  constructor(
    readonly rounds: LightRound[],
    readonly mode: LightMode,
    now: number,
    private readonly options: DrillOptions = {},
  ) {
    this.phase = mode === 'recall' ? 'show' : 'ask';
    this.since = now;
  }

  get current(): LightRound | undefined {
    return this.rounds[this.round];
  }

  /** Durata dell'esposizione di un giro da ricordare. */
  static showMs(round: LightRound): number {
    return round.together ? SHAPE_MS : round.keys.length * (SHOW_MS + SHOW_GAP_MS);
  }

  private same(a: number, b: number): boolean {
    return this.options.anyOctave ? (a - b) % 12 === 0 : a === b;
  }

  noteOn(midi: number, now: number): void {
    this.tick(now);
    const r = this.current;
    if (this.phase !== 'ask' || !r) return;
    if (r.together) {
      const key = r.keys.find((k) => this.same(k.midi, midi));
      if (!key) return this.miss(midi, now);
      // Le note di un accordo valgono insieme solo se arrivano vicine.
      if (this.played.length && now - this.chordSince > (this.options.chordMs ?? CHORD_MS)) this.played = [];
      if (!this.played.length) this.chordSince = now;
      if (!this.played.includes(key.midi)) this.played.push(key.midi);
      if (this.played.length === r.keys.length) this.hit(now);
      return;
    }
    if (!this.same(r.keys[this.at].midi, midi)) return this.miss(midi, now);
    this.played.push(r.keys[this.at].midi);
    this.at++;
    if (this.at === r.keys.length) this.hit(now);
    else if (this.mode === 'recall') this.since = now;
  }

  private miss(midi: number, now: number): void {
    this.wrong = { midi, until: now + WRONG_MS };
    this.errors++;
    this.streak = 0;
    if (this.mode === 'fade') this.wait = Math.max(0, this.wait - 1);
    if (this.current?.together) this.played = [];
    // Il secondo errore nello stesso giro accende la luce: cercare a caso non insegna.
    if (this.errors >= 2 && this.mode !== 'on') this.helped = true;
  }

  private hit(now: number): void {
    const clean = this.errors === 0 && !this.helped;
    if (clean) this.alone++;
    if (this.mode === 'fade') {
      this.streak = clean ? this.streak + 1 : 0;
      if (this.streak >= 2 && this.wait < FADE_STEPS.length - 1) {
        this.wait++;
        this.streak = 0;
      }
    }
    this.phase = 'ok';
    this.since = now;
  }

  tick(now: number): void {
    if (this.wrong && now >= this.wrong.until) this.wrong = null;
    const r = this.current;
    if (!r) return;
    if (this.phase === 'show' && now - this.since >= LightDrill.showMs(r)) {
      this.phase = 'ask';
      this.since = now;
    } else if (this.phase === 'ask') {
      if (r.together && this.played.length && now - this.chordSince > (this.options.chordMs ?? CHORD_MS)) this.played = [];
      if (this.mode === 'fade' && now - this.since >= FADE_STEPS[this.wait] + (this.options.lagMs ?? 0)) this.helped = true;
      if (this.mode === 'recall' && now - this.since >= RECALL_HELP_MS) this.helped = true;
    } else if (this.phase === 'ok' && now - this.since >= (this.mode === 'recall' || r.keys.length > 1 ? OK_MS : OK_MS / 2)) {
      this.round++;
      this.at = 0;
      this.played = [];
      this.errors = 0;
      this.helped = false;
      this.since = now;
      this.phase = this.round >= this.rounds.length ? 'done' : this.mode === 'recall' ? 'show' : 'ask';
    }
  }

  /** «Fammelo rivedere»: la frase si riaccende, ma quel giro non vale come trovato da soli. */
  again(now: number): void {
    if (this.mode !== 'recall' || this.phase !== 'ask') return;
    this.errors = Math.max(1, this.errors);
    this.helped = false;
    this.at = 0;
    this.played = [];
    this.phase = 'show';
    this.since = now;
  }

  view(now: number): DrillView {
    const r = this.current;
    let lit: LightKey[] = [];
    let next: LightKey[] = [];
    if (r && this.phase === 'show') {
      if (r.together) lit = r.keys;
      else {
        const t = now - this.since;
        const i = Math.floor(t / (SHOW_MS + SHOW_GAP_MS));
        if (t - i * (SHOW_MS + SHOW_GAP_MS) < SHOW_MS && r.keys[i]) lit = [r.keys[i]];
      }
    } else if (r && this.phase === 'ask' && (this.mode === 'on' || this.helped)) {
      if (r.together) lit = r.keys.filter((k) => !this.played.includes(k.midi));
      else if (this.mode === 'on' && r.keys.length > 1) {
        // Una scala si vede tutta: il tasto da premere è pieno, gli altri tenui.
        lit = [r.keys[this.at]];
        next = r.keys.slice(this.at + 1);
      } else {
        lit = [r.keys[this.at]];
        const after = this.mode === 'on' ? this.rounds[this.round + 1] : undefined;
        next = after && !after.together ? [after.keys[0]] : [];
      }
    }
    return {
      phase: this.phase, round: Math.min(this.round, this.rounds.length), rounds: this.rounds.length, lit, next: next.filter((k) => !lit.some((l) => l.midi === k.midi)),
      played: [...this.played], wrong: this.wrong?.midi ?? null, helped: this.helped, wait: this.wait, outcome: { asked: this.rounds.length, alone: this.alone },
    };
  }
}

/* ---- la luce a tempo ---- */

/** Giri: luci che si avvicinano, luce solo sul battito, buio tranne il primo tasto. */
export const BEAT_LAPS = 3;
export const BEAT_COUNT_IN = 4;
const BEAT_OK_MS = 150;

export interface BeatHit {
  /** Anticipo (−) o ritardo (+) in millisecondi; null: nota mancata. */
  off: number | null;
}
export interface BeatView {
  /** Battiti dall'inizio: negativi durante l'attacco. */
  beat: number;
  lap: number;
  /** Tasto verso cui vanno le luci, e a che distanza: 1 lontane, 0 unite. */
  target: LightKey | null;
  distance: number;
  /** La luce del tasto è accesa piena (sul battito). */
  on: boolean;
  hits: BeatHit[];
  done: boolean;
}

export class BeatDrill {
  readonly total: number;
  private readonly beatMs: number;
  readonly hits: BeatHit[];
  private readonly start: number;
  wrong = 0;

  constructor(readonly keys: LightKey[], bpm: number, now: number, private readonly latencyMs = 0) {
    this.beatMs = 60_000 / bpm;
    this.total = keys.length * BEAT_LAPS;
    this.hits = Array.from({ length: this.total }, () => ({ off: null }));
    this.start = now + BEAT_COUNT_IN * this.beatMs;
  }

  beatAt(now: number): number {
    return (now - this.start) / this.beatMs;
  }
  timeOf(beat: number): number {
    return this.start + beat * this.beatMs;
  }
  keyOf(beat: number): LightKey | null {
    return beat >= 0 && beat < this.total ? this.keys[beat % this.keys.length] : null;
  }

  noteOn(midi: number, now: number): void {
    const t = now - this.latencyMs;
    const near = Math.round(this.beatAt(t));
    if (near < 0 || near >= this.total) return;
    // Una nota un po' prima o un po' dopo vale per il battito più vicino che la aspetta ancora.
    const candidates = [near, near - 1, near + 1].filter((b) => this.keyOf(b)?.midi === midi && this.hits[b].off === null && Math.abs(t - this.timeOf(b)) < this.beatMs * 0.6);
    if (!candidates.length) {
      this.wrong++;
      return;
    }
    const b = candidates.sort((x, y) => Math.abs(t - this.timeOf(x)) - Math.abs(t - this.timeOf(y)))[0];
    this.hits[b] = { off: Math.round(t - this.timeOf(b)) };
  }

  view(now: number): BeatView {
    const beat = this.beatAt(now);
    const ahead = Math.max(0, Math.ceil(beat));
    const past = Math.floor(beat);
    // Per un quarto di battito dopo l'attacco la luce resta sul tasto appena passato.
    const holding = past >= 0 && past < this.total && beat - past < 0.25;
    const index = holding ? past : ahead;
    const lap = Math.min(BEAT_LAPS - 1, Math.floor(index / this.keys.length));
    const first = index % this.keys.length === 0;
    const target = this.keyOf(index);
    const away = holding ? 0 : Math.min(1, index - beat);
    const visible = target !== null && (lap === 0 || (lap === 1 ? holding : first));
    return {
      beat, lap, target: visible ? target : null, distance: lap === 0 || (lap === 2 && first) ? away : 0, on: holding && visible,
      hits: this.hits, done: beat >= this.total + 0.5,
    };
  }

  outcome(): LightOutcome {
    const good = this.hits.filter((h) => h.off !== null && Math.abs(h.off) <= BEAT_OK_MS).length;
    return { asked: this.total, alone: Math.max(0, good - this.wrong) };
  }
  /** Tendenza: in anticipo o in ritardo, in media (null se ci sono poche note). */
  lean(): number | null {
    const offs = this.hits.flatMap((h) => (h.off === null ? [] : [h.off]));
    return offs.length < 5 ? null : Math.round(offs.reduce((a, b) => a + b, 0) / offs.length);
  }
}

/**
 * Porta un esercizio sui tasti che ci sono: di ottave intere se basta, altrimenti nota per nota.
 * `written` ricorda la nota com'era, per disegnarla sul pentagramma.
 */
export function fitLights(rounds: LightRound[], range: KeyRange): { rounds: LightRound[]; shift: number; folded: boolean } {
  const midis = rounds.flatMap((r) => r.keys.map((k) => k.midi));
  const shift = octaveShift(midis, range);
  if (shift === 0) return { rounds, shift, folded: false };
  const to = shift !== null ? (m: number) => m + shift : foldMap(midis, range);
  return {
    shift: shift ?? 0,
    folded: shift === null,
    rounds: rounds.map((r) => {
      const keys = r.keys.map((k): LightKey => ({ ...k, midi: to(k.midi), written: k.midi }));
      // In un accordo due note finite sullo stesso tasto sono un tasto solo.
      return { ...r, keys: r.together ? keys.filter((k, i) => keys.findIndex((x) => x.midi === k.midi) === i) : keys };
    }),
  };
}
/** Lo stesso per una fila di note senza mani (teoria). */
export function fitMidis(midis: number[], range: KeyRange): number[] {
  const shift = octaveShift(midis, range);
  return midis.map(shift !== null ? (m) => m + shift : foldMap(midis, range));
}
