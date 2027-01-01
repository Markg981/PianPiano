import { keyAlterFor, keyName, keyTonic, mod, pitchClassName, STEP_PC, STEPS, type NoteNaming } from '../music/pitch';
import type { KeyInfo, Pitch } from '../music/model';
import { tr } from '../i18n';
import { pick, rng, type Rng } from './random';

/**
 * Teoria da suonare: capitoli brevi, con esempi che si ascoltano e si vedono accesi sui tasti e
 * una prova a cui si risponde, quando si può, suonando. Le altezze sono calcolate: nessuna scala
 * è scritta a mano, così una tonalità non può avere una nota sbagliata.
 */

export type Key = Pick<KeyInfo, 'fifths' | 'mode'>;
type Spelled = Pick<Pitch, 'step' | 'alter'>;

export interface TheoryExample {
  label: string;
  midis: number[];
  together?: boolean;
  /** Forza di ogni nota: serve a far sentire gli accenti. */
  velocities?: number[];
  /** Durate in battiti; se mancano, un battito ciascuna. */
  beats?: number[];
}
export type TheoryQuestion = { prompt: string; why: string } & (
  | { kind: 'play'; midis: number[]; together?: boolean; /** Tasto di partenza, acceso tenue. */ from?: number }
  | { kind: 'choice'; options: string[]; correct: number; listen?: TheoryExample }
);
export interface TheoryChapter {
  id: string;
  title: string;
  /** Livello del corso da cui torna utile. */
  level: number;
  text: string[];
  examples: (naming: NoteNaming) => TheoryExample[];
  questions: (seed: number, naming: NoteNaming) => TheoryQuestion[];
  /** Il circolo delle quinte ha uno strumento suo. */
  circle?: boolean;
}

/* ---- scale e accordi ---- */

export const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
export const NATURAL_MINOR = [0, 2, 3, 5, 7, 8, 10, 12];
export const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11, 12];
export const MELODIC_MINOR = [0, 2, 3, 5, 7, 9, 11, 12];

const pcOf = (p: Spelled) => mod(STEP_PC[p.step] + p.alter, 12);
/** Tonica vicina al Do centrale: da La sotto a Sol♯ sopra, così la scala resta al centro. */
export const tonicMidi = (key: Key): number => {
  const pc = pcOf(keyTonic(key));
  return pc >= 9 ? 48 + pc : 60 + pc;
};
export const scaleOf = (key: Key, shape: number[] = key.mode === 'major' ? MAJOR : NATURAL_MINOR): number[] => shape.map((x) => tonicMidi(key) + x);

/** Le sette note della tonalità con il loro nome giusto: in Sol c'è Fa♯, non Sol♭. */
export function scaleNames(key: Key, naming: NoteNaming): string[] {
  const at = STEPS.indexOf(keyTonic(key).step);
  return STEPS.map((_, i) => {
    const step = STEPS[(at + i) % 7];
    return pitchClassName({ step, alter: keyAlterFor(step, key.fifths) }, naming);
  });
}

/** I dodici posti del circolo, in senso orario da Do maggiore. Sotto c'è Fa♯, che è anche Sol♭. */
export const CIRCLE = [0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1];
export const signatureText = (fifths: number): string =>
  fifths === 0 ? tr('nessuna alterazione') : fifths === 1 ? tr('1 diesis') : fifths === -1 ? tr('1 bemolle') : fifths > 0 ? tr('{0} diesis', fifths) : tr('{0} bemolli', -fifths);

const major = (fifths: number): Key => ({ fifths, mode: 'major' });
const minor = (fifths: number): Key => ({ fifths, mode: 'minor' });
const triad = (root: number, isMinor: boolean) => [root, root + (isMinor ? 3 : 4), root + 7];
const white = (midi: number, naming: NoteNaming) => pitchClassName({ step: STEPS[[0, 2, 4, 5, 7, 9, 11].indexOf(mod(midi, 12))], alter: 0 }, naming);
const WHITE = [60, 62, 64, 65, 67, 69, 71];

/** Prende `n` elementi diversi, in ordine casuale. */
function sample<T>(r: Rng, list: readonly T[], n: number): T[] {
  const bag = [...list];
  const out: T[] = [];
  while (out.length < n && bag.length) out.push(bag.splice(Math.floor(r() * bag.length), 1)[0]);
  return out;
}
/** Domanda a scelta: le risposte si mescolano, quella giusta è la prima di `options`. */
function choice(r: Rng, prompt: string, options: string[], why: string, listen?: TheoryExample): TheoryQuestion {
  const order = sample(r, options, options.length);
  return { kind: 'choice', prompt, why, options: order, correct: order.indexOf(options[0]), listen };
}

/* ---- accenti da ascoltare ---- */
const pulse = (beats: number, bars: number, label: string): TheoryExample => ({
  label,
  midis: Array.from({ length: beats * bars }, (_, i) => (i % beats === 0 ? 60 : 67)),
  velocities: Array.from({ length: beats * bars }, (_, i) => (i % beats === 0 ? 112 : 46)),
});

export const THEORY: TheoryChapter[] = [
  {
    id: 'toni', level: 1, title: tr('Toni e semitoni'),
    text: [
      tr('Il semitono è il passo più piccolo della tastiera: da un tasto a quello subito accanto, bianco o nero che sia. Due semitoni fanno un tono.'),
      tr('Tra quasi tutti i tasti bianchi vicini c’è un tasto nero, quindi un tono. Fanno eccezione Mi–Fa e Si–Do: lì il tasto nero manca e la distanza è un semitono.'),
    ],
    examples: (n) => [
      { label: tr('Semitono: {0}–{1}', white(64, n), white(65, n)), midis: [64, 65] },
      { label: tr('Tono: {0}–{1}', white(60, n), white(62, n)), midis: [60, 62] },
      { label: tr('Semitono: {0}–{1}', white(71, n), white(72, n)), midis: [71, 72] },
    ],
    questions: (seed, n) => {
      const r = rng(seed);
      return sample(r, WHITE, 7).map((from, i) => {
        const up = r() < 0.5;
        const size = i % 2 === 0 ? 2 : 1;
        const name = white(from, n);
        const prompt = size === 2 ? (up ? tr('Suona un tono sopra {0}', name) : tr('Suona un tono sotto {0}', name)) : up ? tr('Suona un semitono sopra {0}', name) : tr('Suona un semitono sotto {0}', name);
        return { kind: 'play', prompt, from, midis: [from + (up ? size : -size)], why: size === 2 ? tr('Un tono sono due tasti di distanza, contando anche i neri.') : tr('Un semitono è il tasto subito accanto, anche se è bianco.') };
      });
    },
  },
  {
    id: 'alterazioni', level: 3, title: tr('Diesis, bemolle e bequadro'),
    text: [
      tr('Il diesis ♯ alza la nota di un semitono, il bemolle ♭ la abbassa di un semitono. Il bequadro ♮ annulla l’uno e l’altro e riporta la nota al tasto di partenza.'),
      tr('Un segno scritto dentro una battuta vale per quella nota fino alla stanghetta. Un segno scritto in chiave vale per tutto il brano.'),
      tr('Lo stesso tasto può avere due nomi: il tasto nero tra Do e Re è Do diesis se si sale da Do, Re bemolle se si scende da Re.'),
    ],
    examples: (n) => [
      { label: `${white(65, n)}, ${pitchClassName({ step: 'F', alter: 1 }, n)}, ${white(65, n)}`, midis: [65, 66, 65] },
      { label: `${white(71, n)}, ${pitchClassName({ step: 'B', alter: -1 }, n)}, ${white(71, n)}`, midis: [71, 70, 71] },
    ],
    questions: (seed, n) => {
      const r = rng(seed);
      const notes: Array<[Spelled, number]> = [[{ step: 'C', alter: 1 }, 61], [{ step: 'E', alter: -1 }, 63], [{ step: 'F', alter: 1 }, 66], [{ step: 'A', alter: -1 }, 68], [{ step: 'B', alter: -1 }, 70], [{ step: 'D', alter: -1 }, 61], [{ step: 'G', alter: 1 }, 68]];
      const twins: Array<[Spelled, Spelled]> = [[{ step: 'C', alter: 1 }, { step: 'D', alter: -1 }], [{ step: 'D', alter: 1 }, { step: 'E', alter: -1 }], [{ step: 'F', alter: 1 }, { step: 'G', alter: -1 }], [{ step: 'G', alter: 1 }, { step: 'A', alter: -1 }], [{ step: 'A', alter: 1 }, { step: 'B', alter: -1 }]];
      const [a, ...rest] = sample(r, twins, 3);
      return [
        ...sample(r, notes, 4).map(([p, midi]): TheoryQuestion => ({ kind: 'play', prompt: tr('Suona {0}', pitchClassName(p, n)), midis: [midi], why: p.alter > 0 ? tr('Il diesis porta al tasto subito a destra.') : tr('Il bemolle porta al tasto subito a sinistra.') })),
        choice(r, tr('Quale altro nome ha {0}?', pitchClassName(a[0], n)), [a[1], ...rest.map((t) => t[1])].map((p) => pitchClassName(p, n)), tr('È lo stesso tasto nero, visto dal tasto bianco alla sua destra.')),
        choice(r, tr('Che cosa fa il bequadro?'), [tr('Annulla il diesis o il bemolle'), tr('Alza la nota di un tono'), tr('Allunga la nota della metà')], tr('Il bequadro riporta la nota al suo tasto di partenza.')),
        choice(r, tr('Un diesis scritto davanti a una nota, dentro la battuta: fin dove vale?'), [tr('Fino alla fine della battuta'), tr('Solo per quella nota'), tr('Per tutto il brano')], tr('La stanghetta lo cancella. Per tutto il brano valgono solo i segni in chiave.')),
      ];
    },
  },
  {
    id: 'maggiore', level: 3, title: tr('Come si costruisce la scala maggiore'),
    text: [
      tr('Ogni scala maggiore sale con gli stessi passi: tono, tono, semitono, tono, tono, tono, semitono. Partendo da Do bastano i tasti bianchi.'),
      tr('Da un’altra nota servono dei tasti neri per rispettare quei passi: in Sol il settimo suono diventa Fa diesis, in Fa il quarto diventa Si bemolle. Ecco perché esistono i segni in chiave.'),
    ],
    examples: (n) => [0, 1, -1, 2].map((f) => ({ label: keyName(major(f), n), midis: scaleOf(major(f)) })),
    questions: (seed, n) => {
      const r = rng(seed);
      return [
        choice(r, tr('Qual è la regola della scala maggiore?'), [tr('tono, tono, semitono, tono, tono, tono, semitono'), tr('tono, semitono, tono, tono, semitono, tono, tono'), tr('tono, tono, tono, semitono, tono, tono, semitono')], tr('I due semitoni stanno tra terzo e quarto grado e tra settimo e ottavo.')),
        ...sample(r, [1, -1, 2, -2, 3], 3).map((f): TheoryQuestion => ({ kind: 'play', prompt: tr('Suona la scala di {0}, salendo', keyName(major(f), n)), midis: scaleOf(major(f)), from: tonicMidi(major(f)), why: tr('In chiave: {0}.', signatureText(f)) })),
        { kind: 'play', prompt: tr('Suona la scala di {0}, salendo', keyName(major(0), n)), midis: scaleOf(major(0)), from: 60, why: tr('Solo tasti bianchi.') },
      ];
    },
  },
  {
    id: 'minore', level: 4, title: tr('Le tre scale minori'),
    text: [
      tr('La scala minore naturale usa le stesse note della maggiore che sta tre semitoni più in alto, ma parte dal suo sesto suono: La minore ha i tasti bianchi di Do maggiore.'),
      tr('Il suo settimo suono è lontano un tono dalla tonica e non spinge verso la fine. La scala armonica lo alza di un semitono: in La minore il Sol diventa Sol diesis.'),
      tr('La scala melodica alza anche il sesto, così salire è più scorrevole. Scendendo, di solito si torna alla naturale.'),
    ],
    examples: () => [
      { label: tr('Naturale'), midis: scaleOf(minor(0)) },
      { label: tr('Armonica'), midis: scaleOf(minor(0), HARMONIC_MINOR) },
      { label: tr('Melodica'), midis: [...scaleOf(minor(0), MELODIC_MINOR), ...scaleOf(minor(0)).reverse().slice(1)] },
    ],
    questions: (seed, n) => {
      const r = rng(seed);
      const pair = pick(r, [1, -1, 2, -2]);
      const other = sample(r, [3, -3, 0], 2);
      const [f1, f2] = sample(r, [0, -1, 1], 2);
      return [
        { kind: 'play', prompt: tr('Suona la scala di {0} naturale, salendo', keyName(minor(f1), n)), midis: scaleOf(minor(f1)), from: tonicMidi(minor(f1)), why: tr('Ha gli stessi segni di {0}.', keyName(major(f1), n)) },
        { kind: 'play', prompt: tr('Suona la scala di {0} armonica, salendo', keyName(minor(f2), n)), midis: scaleOf(minor(f2), HARMONIC_MINOR), from: tonicMidi(minor(f2)), why: tr('Il settimo suono sale di un semitono: è la sensibile.') },
        choice(r, tr('Qual è la relativa minore di {0}?', keyName(major(pair), n)), [pair, ...other].map((f) => keyName(minor(f), n)), tr('Parte tre semitoni più in basso e ha gli stessi segni in chiave.')),
        choice(r, tr('Quale suono alza la scala minore armonica?'), [tr('Il settimo'), tr('Il terzo'), tr('Il quinto')], tr('Alzandolo nasce la sensibile, che tira verso la tonica.')),
        choice(r, tr('Quale suono distingue il modo maggiore dal minore?'), [tr('Il terzo'), tr('Il quarto'), tr('Il primo')], tr('Nel minore il terzo suono è un semitono più in basso.')),
      ];
    },
  },
  {
    id: 'intervalli', level: 4, title: tr('Gli intervalli'),
    text: [
      tr('L’intervallo è la distanza tra due note. Si conta comprendendo la prima e l’ultima: da Do a Mi è una terza (Do, Re, Mi), da Do a Sol una quinta.'),
      tr('La terza può essere maggiore (quattro semitoni) o minore (tre): è la differenza tra un accordo luminoso e uno più scuro. La quinta giusta ne ha sette, la quarta giusta cinque.'),
    ],
    examples: () => [
      { label: tr('Terza maggiore'), midis: [60, 64] },
      { label: tr('Terza minore'), midis: [60, 63] },
      { label: tr('Quarta giusta'), midis: [60, 65] },
      { label: tr('Quinta giusta'), midis: [60, 67] },
      { label: tr('Ottava'), midis: [60, 72] },
    ],
    questions: (seed, n) => {
      const r = rng(seed);
      const kinds: Array<[number, (x: string) => string, string]> = [
        [4, (x) => tr('Suona una terza maggiore sopra {0}', x), tr('Quattro semitoni.')],
        [3, (x) => tr('Suona una terza minore sopra {0}', x), tr('Tre semitoni.')],
        [5, (x) => tr('Suona una quarta giusta sopra {0}', x), tr('Cinque semitoni.')],
        [7, (x) => tr('Suona una quinta giusta sopra {0}', x), tr('Sette semitoni.')],
      ];
      return [
        ...[...kinds, pick(r, kinds), pick(r, kinds)].map(([size, say, why]): TheoryQuestion => {
          const from = pick(r, WHITE);
          return { kind: 'play', prompt: say(white(from, n)), from, midis: [from + size], why };
        }),
        choice(r, tr('Da {0} a {1}, che intervallo è?', white(62, n), white(69, n)), [tr('Una quinta'), tr('Una quarta'), tr('Una sesta')], tr('Si contano anche la prima e l’ultima nota.')),
      ];
    },
  },
  {
    id: 'quinte', level: 5, title: tr('Il circolo delle quinte'), circle: true,
    text: [
      tr('Salendo di quinta in quinta da Do si aggiunge ogni volta un diesis in chiave: Sol ne ha uno, Re due, La tre. Scendendo di quinta si aggiunge un bemolle: Fa uno, Si bemolle due. In basso le due strade si incontrano: Fa diesis e Sol bemolle sono gli stessi tasti.'),
      tr('All’interno del cerchio c’è la relativa minore, che ha gli stessi segni. Tonalità vicine nel cerchio hanno quasi tutte le note in comune: per questo i brani passano volentieri dall’una all’altra.'),
      tr('Due scorciatoie per leggere l’armatura: con i diesis, la tonica maggiore è un semitono sopra l’ultimo; con i bemolli, dal secondo in poi, è il penultimo.'),
    ],
    examples: () => [],
    questions: (seed, n) => {
      const r = rng(seed);
      const [a, b] = sample(r, [1, 2, 3, 4], 2);
      const [c, d] = sample(r, [-1, -2, -3, -4], 2);
      const near = (f: number) => [f, -f, f > 0 ? (f % 4) + 1 : -((-f % 4) + 1)];
      const rel = pick(r, [1, 2, -1, -2]);
      return [
        choice(r, tr('Che cosa ha in chiave {0}?', keyName(major(a), n)), near(a).map(signatureText), tr('Le sue note: {0}.', scaleNames(major(a), n).join(' '))),
        choice(r, tr('Che cosa ha in chiave {0}?', keyName(major(c), n)), near(c).map(signatureText), tr('Le sue note: {0}.', scaleNames(major(c), n).join(' '))),
        choice(r, tr('In chiave c’è scritto: {0}. Quale tonalità maggiore è?', signatureText(b)), near(b).map((f) => keyName(major(f), n)), tr('La tonica è un semitono sopra l’ultimo diesis.')),
        choice(r, tr('In chiave c’è scritto: {0}. Quale tonalità maggiore è?', signatureText(d)), near(d).map((f) => keyName(major(f), n)), d === -1 ? tr('Un bemolle solo è sempre il Si: Fa maggiore, oppure la sua relativa.') : tr('La tonica è il penultimo bemolle.')),
        { kind: 'play', prompt: tr('Suona la tonica della relativa minore di {0}', keyName(major(rel), n)), from: tonicMidi(major(rel)), midis: [tonicMidi(major(rel)) - 3], why: tr('Tre semitoni sotto: {0}.', keyName(minor(rel), n)) },
        { kind: 'play', prompt: tr('Suona la nota una quinta sopra {0}', white(60, n)), from: 60, midis: [67], why: tr('È il primo passo del circolo in senso orario.') },
      ];
    },
  },
  {
    id: 'gradi', level: 6, title: tr('I gradi della scala'),
    text: [
      tr('Le sette note di una scala si chiamano gradi. Il primo è la tonica, la casa. Il quinto è la dominante, il più forte dopo di lei. Il quarto è la sottodominante.'),
      tr('Il settimo, quando dista un semitono dalla tonica, è la sensibile: suonala e fermati, e sentirai che chiede di salire.'),
    ],
    examples: () => [
      { label: tr('La sensibile resta in sospeso'), midis: [60, 62, 64, 65, 67, 69, 71], beats: [1, 1, 1, 1, 1, 1, 3] },
      { label: tr('La tonica la risolve'), midis: [71, 72], beats: [1, 3] },
      { label: tr('Dominante, tonica'), midis: [67, 60], beats: [1, 2] },
    ],
    questions: (seed, n) => {
      const r = rng(seed);
      const grades: Array<[number, (k: string) => string, string]> = [
        [7, (k) => tr('Suona la dominante di {0}', k), tr('È il quinto grado.')],
        [5, (k) => tr('Suona la sottodominante di {0}', k), tr('È il quarto grado.')],
        [11, (k) => tr('Suona la sensibile di {0}', k), tr('È il settimo grado, un semitono sotto la tonica.')],
      ];
      const keys = sample(r, [0, 1, -1, 2, -2, 3], 6);
      return [
        ...keys.map((f, i): TheoryQuestion => {
          const [size, say, why] = grades[i % 3];
          const t = tonicMidi(major(f));
          return { kind: 'play', prompt: say(keyName(major(f), n)), from: t, midis: [t + size], why };
        }),
        choice(r, tr('Quale grado chiede di salire alla tonica?'), [tr('La sensibile'), tr('La dominante'), tr('La sottodominante')], tr('Le manca un solo semitono.')),
      ];
    },
  },
  {
    id: 'accordi', level: 6, title: tr('Come nasce un accordo'),
    text: [
      tr('Una triade si costruisce saltando una nota sì e una no: prima, terza e quinta. L’accordo maggiore ha sotto una terza maggiore e sopra una minore; il minore il contrario.'),
      tr('La quinta è la stessa in tutti e due: cambia solo il tasto di mezzo, di un semitono.'),
    ],
    examples: () => [
      { label: tr('Maggiore'), midis: triad(60, false), together: true },
      { label: tr('Minore'), midis: triad(60, true), together: true },
      { label: tr('Nota per nota'), midis: triad(60, false) },
    ],
    questions: (seed, n) => {
      const r = rng(seed);
      const roots = sample(r, WHITE.slice(0, 6), 6);
      return [
        ...roots.map((root, i): TheoryQuestion => {
          const isMinor = i % 2 === 1;
          const name = white(root, n);
          return {
            kind: 'play', together: true, from: root, midis: triad(root, isMinor),
            prompt: isMinor ? tr('Suona insieme l’accordo minore su {0}', name) : tr('Suona insieme l’accordo maggiore su {0}', name),
            why: isMinor ? tr('Dal basso: tre semitoni, poi quattro.') : tr('Dal basso: quattro semitoni, poi tre.'),
          };
        }),
        choice(r, tr('Da maggiore a minore: che cosa cambia?'), [tr('La nota di mezzo scende di un semitono'), tr('La nota più alta scende di un tono'), tr('La nota più bassa sale di un semitono')], tr('Prima e quinta restano ferme.')),
      ];
    },
  },
  {
    id: 'misure', level: 5, title: tr('Misure e accenti'),
    text: [
      tr('Nelle misure semplici i due numeri all’inizio del rigo dicono com’è fatta ogni battuta: sopra quanti tempi, sotto quale figura vale un tempo. In 3/4 ci sono tre semiminime.'),
      tr('Il primo tempo ha l’accento più forte. In due si marcia, in tre si balla il valzer, in quattro anche il terzo tempo ha un accento, più leggero.'),
      tr('Nelle misure composte ogni tempo si divide in tre: in 6/8 le crome sono sei ma i tempi sono due, ciascuno di una semiminima col punto.'),
    ],
    examples: () => [pulse(2, 3, tr('In due')), pulse(3, 3, tr('In tre')), pulse(4, 2, tr('In quattro'))],
    questions: (seed) => {
      const r = rng(seed);
      const say = (beats: number) => (beats === 2 ? tr('In due') : beats === 3 ? tr('In tre') : tr('In quattro'));
      return [
        ...sample(r, [2, 3, 4], 3).map((beats) => choice(r, tr('Ascolta gli accenti: in quanti è?'), [beats, ...[2, 3, 4].filter((b) => b !== beats)].map(say), tr('Ogni nota forte è un primo tempo.'), pulse(beats, beats === 4 ? 3 : 4, tr('Ascolta')))),
        choice(r, tr('Quanti tempi ha una battuta di 6/8?'), [tr('Due'), tr('Sei'), tr('Tre')], tr('Sei crome, raggruppate a tre: due tempi.')),
        choice(r, tr('In 3/4, quale tempo è il più forte?'), [tr('Il primo tempo'), tr('Il secondo tempo'), tr('Il terzo tempo')], tr('Il primo tempo di ogni battuta porta l’accento.')),
        choice(r, tr('In 3/4, che cosa dice il numero in basso?'), [tr('Quale figura vale un tempo'), tr('Quanti tempi ha la battuta'), tr('Quante battute ha il brano')], tr('4 vuol dire semiminima, 8 vuol dire croma.')),
      ];
    },
  },
  {
    id: 'segni', level: 6, title: tr('Corona, ottava e parole del tempo'),
    text: [
      tr('La corona 𝄐 sopra una nota la fa durare di più, a gusto di chi suona: spesso è sull’ultima. «8va» con un tratteggio sopra le note dice di suonarle un’ottava più in alto; sotto, un’ottava più in basso.'),
      tr('All’inizio del brano una parola italiana indica il passo. Dal più lento: Largo, Adagio, Andante, Moderato, Allegro, Presto. Dicono anche un carattere, non solo un numero: il metronomo serve da riferimento.'),
      tr('Ritardando (rit.) significa rallentare poco a poco, accelerando (accel.) il contrario; «a tempo» fa tornare alla velocità di prima.'),
    ],
    examples: () => [
      { label: 'Adagio', midis: [60, 62, 64, 65, 67], beats: [1.5, 1.5, 1.5, 1.5, 3] },
      { label: 'Allegro', midis: [60, 62, 64, 65, 67], beats: [0.7, 0.7, 0.7, 0.7, 1.4] },
      { label: tr('Con la corona'), midis: [64, 62, 60], beats: [1, 1, 5] },
    ],
    questions: (seed) => {
      const r = rng(seed);
      const words = ['Largo', 'Adagio', 'Andante', 'Moderato', 'Allegro', 'Presto'];
      const ends = (fast: boolean) => {
        const three = sample(r, [0, 1, 2, 3, 4, 5], 3).sort((a, b) => (fast ? b - a : a - b));
        return three.map((i) => words[i]);
      };
      return [
        choice(r, tr('Qual è il più veloce?'), ends(true), tr('Dal più lento: Largo, Adagio, Andante, Moderato, Allegro, Presto.')),
        choice(r, tr('Qual è il più lento?'), ends(false), tr('Dal più lento: Largo, Adagio, Andante, Moderato, Allegro, Presto.')),
        choice(r, tr('Che cosa fa la corona sopra una nota?'), [tr('La fa durare di più'), tr('La fa suonare più forte'), tr('La fa suonare staccata')], tr('Quanto di più, lo decide chi suona.')),
        choice(r, tr('«8va» sopra le note significa:'), [tr('Un’ottava più in alto'), tr('Un’ottava più in basso'), tr('Otto volte')], tr('Evita di scrivere tanti tagli addizionali.')),
        choice(r, tr('Dopo un «rit.», che cosa dice «a tempo»?'), [tr('Torna alla velocità di prima'), tr('Rallenta ancora'), tr('Fermati')], tr('Chiude il rallentando.')),
      ];
    },
  },
];

export const theoryPassed = (done: Record<string, number> | undefined): number => THEORY.filter((c) => (done?.[c.id] ?? 0) >= 2).length;
/** Il primo capitolo da fare, dal più facile. */
export function nextTheory(done: Record<string, number> | undefined): TheoryChapter | null {
  return [...THEORY].sort((a, b) => a.level - b.level).find((c) => (done?.[c.id] ?? 0) < 2) ?? null;
}
