import { isDone, starsOf, type CourseState, type Journey, type KidActivity } from './journey';
import type { AttemptRecord, LessonProgress, PieceProgress, TrainingState } from '../storage/types';
import { localDay } from '../training/daily';
import { tr } from '../i18n';

/**
 * Figurine (bambini) e traguardi (ragazzi e adulti). Premiano ciò che si è imparato e la
 * costanza nel tempo, mai la serie di giorni consecutivi: saltare un giorno non toglie nulla.
 */

export type StickerArt =
  | 'key' | 'waves' | 'drum' | 'hand' | 'note' | 'notes' | 'staff' | 'stars' | 'star' | 'sun' | 'week' | 'world' | 'curtain' | 'cup';

export interface Sticker {
  id: string;
  title: string;
  /** Come si vince, detto al bambino. */
  how: string;
  art: StickerArt;
  /** Numero o sigla disegnata sulla figurina. */
  label?: string;
}

export interface KidFacts {
  done: number;
  total: number;
  stars: number;
  /** Tappe con tre stelle. */
  perfect: number;
  byKind: Partial<Record<KidActivity['kind'], number>>;
  /** Per ogni mondo: tutte le tappe fatte. */
  worlds: boolean[];
  /** Giorni diversi in cui si è suonato. */
  days: number;
  concerts: number;
}

export function kidFacts(journey: Journey, state: CourseState, lessonsDone: ReadonlySet<string>, days: readonly string[]): KidFacts {
  const facts: KidFacts = { done: 0, total: journey.stages.length, stars: 0, perfect: 0, byKind: {}, worlds: journey.worlds.map(() => true), days: new Set(days).size, concerts: state.concerts ?? 0 };
  for (const s of journey.stages) {
    if (!isDone(s, state, lessonsDone)) {
      facts.worlds[s.world] = false;
      continue;
    }
    const stars = starsOf(s, state);
    facts.done++;
    facts.stars += stars;
    if (stars === 3) facts.perfect++;
    facts.byKind[s.activity.kind] = (facts.byKind[s.activity.kind] ?? 0) + 1;
  }
  return facts;
}

const SONG_KINDS: Array<KidActivity['kind']> = ['song', 'tune', 'piece'];
const EAR_KINDS: Array<KidActivity['kind']> = ['echo', 'updown'];

interface Rule {
  sticker: Sticker;
  earned: (f: KidFacts) => boolean;
}

function rules(journey: Journey): Rule[] {
  const has = (kinds: Array<KidActivity['kind']>) => journey.stages.filter((s) => kinds.includes(s.activity.kind)).length;
  const count = (f: KidFacts, kinds: Array<KidActivity['kind']>) => kinds.reduce((n, k) => n + (f.byKind[k] ?? 0), 0);
  /** Quante ne servono: mai più di quante il viaggio ne contiene. */
  const need = (kinds: Array<KidActivity['kind']>, wanted: number) => Math.min(wanted, has(kinds));
  const list: Rule[] = [
    { sticker: { id: 'start', title: tr('Primo passo'), how: tr('Finisci la tua prima tappa.'), art: 'key' }, earned: (f) => f.done >= 1 },
    { sticker: { id: 'ear', title: tr('Orecchio fino'), how: tr('Finisci i giochi di ascolto.'), art: 'waves' }, earned: (f) => count(f, EAR_KINDS) >= need(EAR_KINDS, 3) },
    { sticker: { id: 'beat', title: tr('Cuore di tamburo'), how: tr('Finisci i giochi del tamburo.'), art: 'drum' }, earned: (f) => count(f, ['rhythm']) >= need(['rhythm'], 2) },
    { sticker: { id: 'fingers', title: tr('Cinque dita'), how: tr('Impara i numeri delle dita.'), art: 'hand' }, earned: (f) => count(f, ['fingers']) >= 1 },
    { sticker: { id: 'song-1', title: tr('Prima canzone'), how: tr('Suona la tua prima canzone.'), art: 'note' }, earned: (f) => count(f, SONG_KINDS) >= 1 },
    { sticker: { id: 'song-5', title: tr('Cinque canzoni'), how: tr('Suona cinque canzoni.'), art: 'notes', label: '5' }, earned: (f) => count(f, SONG_KINDS) >= 5 },
  ];
  if (has(['read']) > 0) {
    list.push({ sticker: { id: 'reader', title: tr('Leggo le note'), how: tr('Finisci un gioco con le note sul rigo.'), art: 'staff' }, earned: (f) => count(f, ['read']) >= 1 });
  }
  list.push(
    { sticker: { id: 'perfect', title: tr('Tre stelle!'), how: tr('Finisci una tappa con tre stelle.'), art: 'stars' }, earned: (f) => f.perfect >= 1 },
    { sticker: { id: 'stars-10', title: tr('Dieci stelle'), how: tr('Raccogli dieci stelle.'), art: 'star', label: '10' }, earned: (f) => f.stars >= 10 },
    { sticker: { id: 'stars-30', title: tr('Trenta stelle'), how: tr('Raccogli trenta stelle.'), art: 'star', label: '30' }, earned: (f) => f.stars >= 30 },
    { sticker: { id: 'stars-60', title: tr('Sessanta stelle'), how: tr('Raccogli sessanta stelle.'), art: 'star', label: '60' }, earned: (f) => f.stars >= 60 },
    { sticker: { id: 'stars-120', title: tr('Centoventi stelle'), how: tr('Raccogli centoventi stelle.'), art: 'star', label: '120' }, earned: (f) => f.stars >= 120 },
    { sticker: { id: 'days-3', title: tr('Tre giorni di musica'), how: tr('Suona in tre giorni diversi.'), art: 'sun', label: '3' }, earned: (f) => f.days >= 3 },
    { sticker: { id: 'days-7', title: tr('Sette giorni di musica'), how: tr('Suona in sette giorni diversi.'), art: 'week', label: '7' }, earned: (f) => f.days >= 7 },
  );
  journey.worlds.forEach((w, i) =>
    list.push({ sticker: { id: `world-${i + 1}`, title: w.title, how: tr('Finisci tutte le tappe di «{0}».', w.title), art: 'world', label: String(i + 1) }, earned: (f) => f.worlds[i] }),
  );
  list.push(
    { sticker: { id: 'concert', title: tr('Primo concerto'), how: tr('Fai un concerto per chi vuoi tu.'), art: 'curtain' }, earned: (f) => f.concerts >= 1 },
    { sticker: { id: 'journey', title: tr('Viaggio completato'), how: tr('Finisci tutte le tappe del viaggio.'), art: 'cup' }, earned: (f) => f.done >= f.total },
  );
  return list;
}

export function kidStickers(journey: Journey): Sticker[] {
  return rules(journey).map((r) => r.sticker);
}

/** Aggiunge le figurine appena vinte. Quelle già in album non si perdono mai. */
export function awardStickers(journey: Journey, state: CourseState, facts: KidFacts, now: number): { state: CourseState; fresh: Sticker[] } {
  const fresh = rules(journey).filter((r) => state.stickers[r.sticker.id] === undefined && r.earned(facts)).map((r) => r.sticker);
  if (fresh.length === 0) return { state, fresh };
  const stickers = { ...state.stickers };
  for (const s of fresh) stickers[s.id] = now;
  return { state: { ...state, stickers }, fresh };
}

/* ---- traguardi per ragazzi e adulti ---- */

export interface StudyFacts {
  lessons: number;
  lessonsTotal: number;
  /** Brani portati in fondo in «Aspetta che suoni» o «A tempo». */
  pieces: number;
  piecesTimed: number;
  twoHandsTimed: boolean;
  /** Un tentativo completo e sicuro con il livello di aiuti «Nessuno». */
  noAids: boolean;
  days: number;
  recordings: number;
  sightLevel: number;
  /** Velocità più alta raggiunta in un esercizio di tecnica. */
  techniqueBpm: number;
}

export interface Milestone {
  id: string;
  title: string;
  done: boolean;
  /** Dove si è arrivati, per i traguardi a più passi. */
  progress?: string;
  /** Quanto manca, da 0 a 1: serve a proporre il traguardo più vicino. */
  ratio: number;
}

const unit = (x: number) => Math.min(1, Math.max(0, x));

export function milestones(f: StudyFacts): Milestone[] {
  const steps = (id: string, title: string, value: number, goal: number): Milestone => ({
    id,
    title,
    done: value >= goal,
    progress: value >= goal || goal === 1 ? undefined : tr('{0} di {1}', Math.min(value, goal), goal),
    ratio: unit(value / goal),
  });
  const flag = (id: string, title: string, done: boolean): Milestone => ({ id, title, done, ratio: done ? 1 : 0 });
  return [
    steps('lesson-1', tr('Prima lezione completata'), f.lessons, 1),
    steps('lessons-half', tr('Metà del percorso base'), f.lessons, Math.ceil(f.lessonsTotal / 4)),
    // Il percorso base è la prima metà del corso (livelli 1–4): chi l'ha già finito conserva il traguardo.
    steps('lessons-all', tr('Percorso base completato'), f.lessons, Math.ceil(f.lessonsTotal / 2)),
    steps('course-all', tr('Corso completo: tutti gli otto livelli'), f.lessons, f.lessonsTotal),
    steps('piece-1', tr('Primo brano suonato fino in fondo'), f.pieces, 1),
    steps('timed-1', tr('Primo brano a tempo'), f.piecesTimed, 1),
    steps('timed-5', tr('Cinque brani a tempo'), f.piecesTimed, 5),
    flag('two-hands', tr('Un brano a due mani, a tempo'), f.twoHandsTimed),
    flag('no-aids', tr('Un brano suonato leggendo solo lo spartito'), f.noAids),
    steps('days-3', tr('Tre giorni di pratica'), f.days, 3),
    steps('days-7', tr('Sette giorni di pratica'), f.days, 7),
    steps('days-30', tr('Trenta giorni di pratica'), f.days, 30),
    steps('record-1', tr('Prima registrazione conservata'), f.recordings, 1),
    // Qui il punto di partenza non è zero: la lettura parte dal livello 1, la tecnica da un tempo comodo.
    {
      id: 'sight-4',
      title: tr('Lettura a prima vista: livello 4'),
      done: f.sightLevel >= 4,
      progress: f.sightLevel > 1 && f.sightLevel < 4 ? tr('sei al livello {0}', f.sightLevel) : undefined,
      ratio: unit((f.sightLevel - 1) / 3),
    },
    {
      id: 'tempo-100',
      title: tr('Una scala o un arpeggio a 100 BPM'),
      done: f.techniqueBpm >= 100,
      progress: f.techniqueBpm > 0 && f.techniqueBpm < 100 ? tr('sei a {0} BPM', f.techniqueBpm) : undefined,
      ratio: unit((f.techniqueBpm - 50) / 50),
    },
  ];
}

export interface StudyInput {
  lessonsTotal: number;
  lessonProgress: readonly LessonProgress[];
  pieceProgress: readonly PieceProgress[];
  attempts: readonly AttemptRecord[];
  /** Brani che hanno davvero due parti: «due mani» conta solo lì. */
  twoHandsIds: ReadonlySet<string>;
  recordings: number;
  training: TrainingState | undefined;
}

/** I fatti che servono ai traguardi, ricavati da ciò che l'app conserva già. */
export function studyFacts(i: StudyInput): StudyFacts {
  const pieces = i.attempts.filter((a) => a.targetKind === 'piece' && a.result.completed && !a.result.demo);
  const days = new Set(i.training?.days ?? []);
  for (const a of i.attempts) days.add(localDay(a.at));
  return {
    lessons: i.lessonProgress.filter((p) => p.status === 'completed').length,
    lessonsTotal: i.lessonsTotal,
    pieces: i.pieceProgress.filter((p) => p.completedWait || p.completedTimed).length,
    piecesTimed: i.pieceProgress.filter((p) => p.completedTimed).length,
    twoHandsTimed: pieces.some((a) => a.result.mode === 'timed' && a.result.hands === 'both' && i.twoHandsIds.has(a.targetId)),
    noAids: pieces.some((a) => a.result.view === 'score' && a.result.expectedNotes > 0 && a.result.correctNotes / a.result.expectedNotes >= 0.85),
    days: days.size,
    recordings: i.recordings,
    sightLevel: i.training?.sight?.level ?? 0,
    techniqueBpm: Math.max(0, ...Object.values(i.training?.technique ?? {})),
  };
}

/**
 * Un traguardo raggiunto resta raggiunto: l'archivio conserva solo gli ultimi tentativi,
 * quindi la data viene scritta nel profilo la prima volta che il traguardo risulta superato.
 */
export function reachMilestones(list: readonly Milestone[], reached: Readonly<Record<string, number>>, now: number): { reached: Record<string, number>; fresh: Milestone[] } {
  const fresh = list.filter((m) => m.done && reached[m.id] === undefined);
  if (fresh.length === 0) return { reached: reached as Record<string, number>, fresh };
  const next = { ...reached };
  for (const m of fresh) next[m.id] = now;
  return { reached: next, fresh };
}

/** Il traguardo non ancora raggiunto a cui manca meno; a parità, il primo dell'elenco. */
export function nearestMilestone<M extends Milestone>(list: readonly M[]): M | null {
  let best: M | null = null;
  for (const m of list) if (!m.done && (!best || m.ratio > best.ratio)) best = m;
  return best;
}
