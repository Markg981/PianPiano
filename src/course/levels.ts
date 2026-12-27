import { LESSONS } from '../content/lessons';
import { tr } from '../i18n';
import type { AgeBand, LessonProgress, PieceProgress, TrainingState } from '../storage/types';
import { TECHNIQUE_KEYS, techniqueId } from '../training/technique';
import { AGE_PLANS } from './ages';

/**
 * Il programma di studio, livello per livello, come lo darebbe un insegnante: che cosa studiare
 * (le lezioni), che cosa portare in repertorio (brani a scelta), quale tecnica, quanta lettura e
 * quanto orecchio. Quando tutte le voci sono a posto il livello è superato e si passa al
 * successivo. È un dato, non codice: per cambiare il programma basta modificare l'elenco.
 *
 * Nulla è bloccato: il programma dice che cosa manca, non che cosa è vietato.
 */
export interface Level {
  /** Non va mai riusato per un livello diverso: la data in cui è stato superato è salvata con questo nome. */
  id: string;
  title: string;
  /** Che cosa si sa fare alla fine. */
  aim: string;
  /** Come studiare in questo livello: il consiglio che darebbe l'insegnante. */
  advice: string;
  units: number[];
  /** Brani tra cui scegliere, e quanti portarne fino in fondo. */
  repertoire: string[];
  need: number;
  /** I brani vanno suonati «A tempo»; nel primo livello, dove il battito non è ancora stato studiato, basta «Aspetta che suoni». */
  timed: boolean;
  /** Scala da portare a questo tempo (una mano basta), oppure nessuna. */
  scale: { key: string; bpm: number } | null;
  /** Livello di lettura a prima vista da raggiungere; 0 = non richiesto. */
  sight: number;
  /** Livello da raggiungere in «Ritrova la nota»; 0 = non richiesto. */
  ear: number;
}

export const LEVELS: Level[] = [
  {
    id: 'l1',
    title: tr('Primi passi'),
    aim: tr('Ti orienti sulla tastiera, suoni con le cinque dita di ciascuna mano e leggi le prime note.'),
    advice: tr('Poco e spesso: dieci minuti al giorno valgono più di un’ora la domenica. Siediti comodo, spalle basse, dita morbide e un po’ curve, come se tenessi una pallina.'),
    units: [1, 2, 3, 4],
    repertoire: ['base/tre-note', 'base/cinque-dita', 'base/hot-cross-buns', 'base/mary-lamb', 'base/passi-sinistra'],
    need: 2,
    timed: false,
    scale: null,
    sight: 2,
    ear: 0,
  },
  {
    id: 'l2',
    title: tr('Ritmo e due mani'),
    aim: tr('Tieni il battito, conti le pause e suoni le due mani insieme, con i primi accordi.'),
    advice: tr('Il tempo giusto per studiare è quello a cui non sbagli. Parti lento, conta a voce alta e alza il metronomo solo quando il passaggio viene tre volte di fila.'),
    units: [5, 6, 7, 8],
    repertoire: [
      'base/battiti-silenzi',
      'base/fra-martino',
      'base/ponte-di-londra',
      'base/vecchia-fattoria',
      'base/tanti-auguri',
      'base/due-mani-a-turno',
      'base/au-clair-de-la-lune',
      'base/inno-alla-gioia',
      'base/primi-accordi',
      'base/crome-in-fila',
      'base/il-punto',
    ],
    need: 3,
    timed: true,
    scale: null,
    sight: 3,
    ear: 2,
  },
  {
    id: 'l3',
    title: tr('Scale, tonalità e accordi'),
    aim: tr('Suoni la scala di Do, entri in Sol maggiore e accompagni una melodia con tre accordi, anche in tre quarti.'),
    advice: tr('Un brano nuovo si impara a pezzi: mani separate, poche battute alla volta, poi si uniscono. Comincia sempre dal passaggio più difficile, non dall’inizio.'),
    units: [9, 10, 11, 12],
    repertoire: [
      'base/scala-e-ritorno',
      'base/yankee-doodle',
      'base/passeggiata-in-sol',
      'base/ah-vous-dirai-je',
      'base/jingle-bells',
      'base/piccolo-valzer',
      'base/tre-accordi',
      'base/oh-susanna',
      'base/amazing-grace',
      'base/astro-del-ciel',
    ],
    need: 3,
    timed: true,
    scale: { key: 'C', bpm: 72 },
    sight: 5,
    ear: 3,
  },
  {
    id: 'l4',
    title: tr('Espressione e stile'),
    aim: tr('Suoni legato e staccato, in La minore e in Fa maggiore, e accompagni con accordi spezzati e basso albertino.'),
    advice: tr('Adesso conta come suoni, non solo che cosa. Registrati e riascoltati: l’orecchio è il tuo insegnante. Chiediti dove respira la frase e quale mano deve cantare. Con la tastiera collegata con il cavo, alla fine di ogni esecuzione la voce «Il tocco» ti dice se legato e staccato sono venuti.'),
    units: [13, 14, 15, 16],
    repertoire: [
      'base/sera-d-inverno',
      'base/canta-e-saltella',
      'base/ninna-nanna',
      'base/auld-lang-syne',
      'base/canone-pachelbel',
      'base/minuetto-in-sol',
      'base/greensleeves',
      'base/sonatina-del-mattino',
      'base/per-elisa',
    ],
    need: 3,
    timed: true,
    scale: { key: 'F', bpm: 80 },
    sight: 6,
    ear: 4,
  },
  {
    id: 'l5',
    title: tr('Ritmo vivo'),
    aim: tr('Suoni semicrome, ritmi puntati, sincopi e terzine, e ti muovi nel tempo di sei ottavi.'),
    advice: tr('Un ritmo nuovo si impara prima con la voce e con le mani sul tavolo, poi sui tasti. Tieni il metronomo acceso e abbassalo finché ogni nota cade al suo posto: la velocità verrà dopo.'),
    units: [17, 18, 19, 20],
    repertoire: [
      'base/marcia-col-punto',
      'base/giga-del-sabato',
      'base/il-mulino',
      'base/terzine-in-barca',
      'base/minuetto-k2',
      'base/innocenza',
      'base/pastorale',
      'base/corrente-limpida',
      'base/the-entertainer',
    ],
    need: 3,
    timed: true,
    scale: { key: 'G', bpm: 88 },
    sight: 7,
    ear: 4,
  },
  {
    id: 'l6',
    title: tr('Tonalità nuove'),
    aim: tr('Suoni in Re e in Si bemolle maggiore, in Sol, Re e Mi minore, e concludi con una cadenza.'),
    advice: tr('Prima di suonare un brano guarda i segni in chiave, suona la scala e la sua cadenza: le dita imparano dove sono i tasti neri prima di incontrarli. Cinque minuti di scale, ben fatte, ogni giorno.'),
    units: [21, 22, 23, 24],
    repertoire: [
      'base/girotondo-in-re',
      'base/canzone-in-si-bemolle',
      'base/danza-antica',
      'base/corale-delle-cadenze',
      'base/canzone-francese',
      'base/minuetto-sol-minore',
      'base/soldatini-di-legno',
    ],
    need: 3,
    timed: true,
    scale: { key: 'D', bpm: 88 },
    sight: 7,
    ear: 5,
  },
  {
    id: 'l7',
    title: tr('Due voci e forma'),
    aim: tr('Le tue mani sono indipendenti, segui due voci e leggi ritornelli, Da Capo e segni di dinamica.'),
    advice: tr('Quando due voci si intrecciano, suonane una e canta l’altra: è il modo più rapido per imparare ad ascoltarle tutte e due. Poi decidi la dinamica prima di cominciare, non mentre suoni.'),
    units: [25, 26, 27, 28],
    repertoire: [
      'base/piccolo-canone',
      'base/dialogo',
      'base/minuetto-e-trio',
      'base/eco-nella-valle',
      'base/minuetto-in-sol-completo',
      'base/preludio-in-do',
      'base/bourree-in-mi-minore',
      'base/musette',
      'base/candore',
    ],
    need: 3,
    timed: true,
    scale: { key: 'Em', bpm: 88 },
    sight: 8,
    ear: 5,
  },
  {
    id: 'l8',
    title: tr('Velocità e stile'),
    aim: tr('Hai scale e arpeggi sicuri, conosci gli abbellimenti e sai studiare da solo un brano d’autore dall’inizio alla fine.'),
    advice: tr('Tieni sempre tre brani: uno nuovo da studiare, uno da perfezionare e uno che sai già e suoni per piacere. Suona per qualcuno, anche solo in famiglia: è lì che un brano diventa tuo.'),
    units: [29, 30, 31, 32],
    repertoire: [
      'base/studio-delle-scale',
      'base/aria-ornata',
      'base/salti-di-gioia',
      'base/tenero-fiore',
      'base/per-elisa-prima-parte',
      'base/sonatina-clementi',
      'base/arabesca',
      'base/marcia-alla-turca',
      'base/ballata',
    ],
    need: 3,
    timed: true,
    scale: { key: 'Bb', bpm: 96 },
    sight: 8,
    ear: 5,
  },
];

export type LevelItemKind = 'lessons' | 'repertoire' | 'scale' | 'sight' | 'ear';

export interface LevelItem {
  kind: LevelItemKind;
  done: boolean;
  /** Dove si è arrivati e dove bisogna arrivare. */
  value: number;
  goal: number;
  /** Da 0 a 1. */
  ratio: number;
}

export interface LevelStatus {
  level: Level;
  /** Posizione nell'elenco, da 1. */
  number: number;
  items: LevelItem[];
  done: boolean;
  ratio: number;
  /** Lezioni del livello ancora da completare, in ordine. */
  lessonsLeft: string[];
  /** Brani del programma già portati fino in fondo. */
  piecesDone: string[];
}

export interface LevelInput {
  band: AgeBand;
  lessonProgress: readonly LessonProgress[];
  pieceProgress: readonly PieceProgress[];
  training: TrainingState | undefined;
}

const unit = (x: number) => Math.min(1, Math.max(0, x));

/** Tempo chiesto per la scala: mani piccole, tempi più comodi (lo stesso fattore delle lezioni). */
export function scaleGoal(level: Level, band: AgeBand): number {
  if (!level.scale) return 0;
  return Math.round((level.scale.bpm * (AGE_PLANS[band]?.tempo ?? 1)) / 4) * 4;
}

/** Tempo più alto raggiunto nella scala del livello, con una mano o con due. */
export function scaleBest(level: Level, training: TrainingState | undefined): number {
  const key = TECHNIQUE_KEYS.find((k) => k.id === level.scale?.key);
  if (!key) return 0;
  const best = training?.technique ?? {};
  return Math.max(0, ...(['R', 'L', 'both'] as const).map((hands) => best[techniqueId('scale', key, hands)] ?? 0));
}

export function levelStatus(level: Level, number: number, input: LevelInput): LevelStatus {
  const completed = new Set(input.lessonProgress.filter((p) => p.status === 'completed').map((p) => p.lessonId));
  const lessons = LESSONS.filter((l) => level.units.includes(l.unit));
  const lessonsLeft = lessons.filter((l) => !completed.has(l.id)).map((l) => l.id);
  const piecesDone = level.repertoire.filter((id) => {
    const p = input.pieceProgress.find((x) => x.pieceId === id);
    return !!p && (p.completedTimed || (!level.timed && p.completedWait));
  });
  const step = (kind: LevelItemKind, value: number, goal: number, from = 0): LevelItem => ({
    kind,
    value,
    goal,
    done: value >= goal,
    ratio: goal > from ? unit((value - from) / (goal - from)) : 1,
  });

  const items: LevelItem[] = [
    step('lessons', lessons.length - lessonsLeft.length, lessons.length),
    step('repertoire', Math.min(piecesDone.length, level.need), level.need),
  ];
  if (level.scale) items.push(step('scale', scaleBest(level, input.training), scaleGoal(level, input.band), 40));
  // Lettura e orecchio partono dal livello 1, non da zero.
  if (level.sight > 0) items.push(step('sight', input.training?.sight?.level ?? 1, level.sight, 1));
  if (level.ear > 0) items.push(step('ear', input.training?.ear?.note ?? 1, level.ear, 1));

  return {
    level,
    number,
    items,
    done: items.every((i) => i.done),
    ratio: items.reduce((sum, i) => sum + i.ratio, 0) / items.length,
    lessonsLeft,
    piecesDone,
  };
}

export function levelStatuses(input: LevelInput): LevelStatus[] {
  return LEVELS.map((level, i) => levelStatus(level, i + 1, input));
}

/** Nome con cui la data di un livello superato viene salvata tra i traguardi del profilo. */
export const levelKey = (level: Level) => `level:${level.id}`;

/**
 * Un livello superato resta superato: lettura e orecchio possono anche scendere, e l'archivio
 * conserva solo gli ultimi tentativi. La data si scrive la prima volta che il livello risulta fatto.
 */
export function passLevels(statuses: readonly LevelStatus[], reached: Readonly<Record<string, number>>, now: number): { reached: Record<string, number>; fresh: LevelStatus[] } {
  const fresh = statuses.filter((s) => s.done && reached[levelKey(s.level)] === undefined);
  if (fresh.length === 0) return { reached: reached as Record<string, number>, fresh };
  const next = { ...reached };
  for (const s of fresh) next[levelKey(s.level)] = now;
  return { reached: next, fresh };
}

/** Il livello su cui si sta lavorando: il primo non ancora superato (l'ultimo, se sono tutti fatti). */
export function currentLevel(statuses: readonly LevelStatus[], reached: Readonly<Record<string, number>>): LevelStatus {
  return statuses.find((s) => reached[levelKey(s.level)] === undefined && !s.done) ?? statuses[statuses.length - 1];
}

/** La voce del programma a cui conviene dedicarsi adesso: la prima non ancora a posto. */
export function nextItem(status: LevelStatus): LevelItem | null {
  return status.items.find((i) => !i.done) ?? null;
}

/** Il livello a cui appartiene un'unità del percorso. */
export function levelOfUnit(unitNumber: number): Level | null {
  return LEVELS.find((l) => l.units.includes(unitNumber)) ?? null;
}
