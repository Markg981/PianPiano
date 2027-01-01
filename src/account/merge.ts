import type { InstrumentProfile, LearnerProfile, LessonProgress, PieceProgress, TrainingState } from '../storage/types';

/** Gli archivi che seguono l'account. Striscia LED, microfono e ritardo restano del dispositivo. */
export const SYNC_STORES = ['profiles', 'instruments', 'lessonProgress', 'pieceProgress', 'attempts', 'importedPieces', 'recordings'] as const;
export type SyncStore = (typeof SYNC_STORES)[number];
export type Row = Record<string, unknown>;

/** Righe che una volta scritte non cambiano più: non serve confrontarne il contenuto. */
export const FIXED_STORES: ReadonlySet<SyncStore> = new Set(['attempts', 'recordings']);
const DAYS_KEPT = 200;

const maxOf = (a: number | null | undefined, b: number | null | undefined): number | null =>
  a == null ? (b ?? null) : b == null ? a : Math.max(a, b);
const minOf = (a: number | null | undefined, b: number | null | undefined): number | null =>
  a == null ? (b ?? null) : b == null ? a : Math.min(a, b);

function eachKey(a: Record<string, number> | undefined, b: Record<string, number> | undefined, pick: (x: number, y: number) => number): Record<string, number> {
  const out = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b ?? {})) out[k] = k in out ? pick(out[k], v) : v;
  return out;
}

function mergeTraining(newer: TrainingState | undefined, older: TrainingState | undefined): TrainingState | undefined {
  if (!newer || !older) return newer ?? older;
  const out: TrainingState = { ...older, ...newer };
  if (newer.technique || older.technique) out.technique = eachKey(newer.technique, older.technique, Math.max);
  if (newer.ear || older.ear) out.ear = eachKey(newer.ear as Record<string, number>, older.ear as Record<string, number>, Math.max) as TrainingState['ear'];
  if (newer.lights || older.lights) out.lights = eachKey(newer.lights, older.lights, Math.max);
  if (newer.theory || older.theory) out.theory = eachKey(newer.theory, older.theory, Math.max);
  if (newer.rhythm != null || older.rhythm != null) out.rhythm = maxOf(newer.rhythm, older.rhythm) ?? undefined;
  if (newer.days || older.days) out.days = [...new Set([...(newer.days ?? []), ...(older.days ?? [])])].sort().reverse().slice(0, DAYS_KEPT);
  if (newer.daily && older.daily) {
    if (newer.daily.day !== older.daily.day) out.daily = newer.daily.day > older.daily.day ? newer.daily : older.daily;
    else {
      const ids = new Set(newer.daily.items.map((i) => i.id));
      out.daily = { ...newer.daily, done: [...new Set([...newer.daily.done, ...older.daily.done.filter((id) => ids.has(id))])] };
    }
  }
  return out;
}

/**
 * Lo stesso profilo cambiato su due dispositivi: le scelte (nome, impostazioni, preferiti) sono
 * quelle più recenti, ciò che si conquista suonando (stelle, traguardi, giorni, livelli) si somma.
 */
export function mergeProfiles(a: LearnerProfile, b: LearnerProfile): LearnerProfile {
  const [newer, older] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
  const out: LearnerProfile = { ...newer, createdAt: Math.min(a.createdAt, b.createdAt) };
  if (a.course || b.course) {
    out.course = {
      ...(older.course ?? {}),
      ...(newer.course ?? {}),
      stars: eachKey(a.course?.stars, b.course?.stars, Math.max),
      stickers: eachKey(a.course?.stickers, b.course?.stickers, Math.min),
    };
    const concerts = maxOf(a.course?.concerts, b.course?.concerts);
    if (concerts != null) out.course.concerts = concerts;
  }
  if (a.milestones || b.milestones) out.milestones = eachKey(a.milestones, b.milestones, Math.min);
  const training = mergeTraining(newer.training, older.training);
  if (training) out.training = training;
  if (!newer.assessment && older.assessment) out.assessment = older.assessment;
  return out;
}

function mergeLesson(a: LessonProgress, b: LessonProgress): LessonProgress {
  const newer = a.updatedAt >= b.updatedAt ? a : b;
  return {
    ...newer,
    status: a.status === 'completed' || b.status === 'completed' ? 'completed' : 'started',
    attempts: Math.max(a.attempts, b.attempts),
    completedAt: minOf(a.completedAt, b.completedAt),
  };
}

function mergePiece(a: PieceProgress, b: PieceProgress): PieceProgress {
  const [newer, older] = a.lastPlayedAt >= b.lastPlayedAt ? [a, b] : [b, a];
  const out: PieceProgress = {
    ...older,
    ...newer,
    attempts: Math.max(a.attempts, b.attempts),
    completedWait: a.completedWait || b.completedWait,
    completedTimed: a.completedTimed || b.completedTimed,
    bestCorrectRatio: maxOf(a.bestCorrectRatio, b.bestCorrectRatio),
    transpositions: { ...older.transpositions, ...newer.transpositions },
  };
  if (a.learn || b.learn) out.learn = { done: [...new Set([...(newer.learn?.done ?? []), ...(older.learn?.done ?? [])])] };
  return out;
}

/** Unisce due versioni della stessa riga. `local` è quella di questo dispositivo. */
export function mergeRow(store: SyncStore, local: Row, remote: Row): Row {
  switch (store) {
    case 'profiles':
      return mergeProfiles(local as unknown as LearnerProfile, remote as unknown as LearnerProfile) as unknown as Row;
    case 'lessonProgress':
      return mergeLesson(local as unknown as LessonProgress, remote as unknown as LessonProgress) as unknown as Row;
    case 'pieceProgress':
      return mergePiece(local as unknown as PieceProgress, remote as unknown as PieceProgress) as unknown as Row;
    case 'instruments': {
      // Una calibrazione vera vale più di una misura presa da un modello.
      const [l, r] = [local, remote] as unknown as [InstrumentProfile, InstrumentProfile];
      const base = (r.calibratedAt ?? 0) > (l.calibratedAt ?? 0) ? r : l;
      // Tipo, tocco e pedale si cambiano a parte: vale l'ultima scelta, da qualunque dispositivo arrivi.
      const traits = (r.traitsAt ?? 0) > (l.traitsAt ?? 0) ? r : l;
      return (traits.traitsAt ? { ...base, action: traits.action, touch: traits.touch, pedal: traits.pedal, traitsAt: traits.traitsAt } : base) as unknown as Row;
    }
    case 'importedPieces':
      return local;
    default:
      return remote;
  }
}

export function rowKey(store: SyncStore, row: Row): string {
  if (store === 'lessonProgress') return JSON.stringify([row.profileId, row.lessonId]);
  if (store === 'pieceProgress') return JSON.stringify([row.profileId, row.pieceId]);
  return String(row.id);
}

/** La chiave dell'archivio locale corrispondente. */
export function localKey(store: SyncStore, key: string): string | [string, string] {
  return store === 'lessonProgress' || store === 'pieceProgress' ? (JSON.parse(key) as [string, string]) : key;
}

/**
 * Una riga in forma sempre uguale: il database riordina le proprietà, quindi il confronto non può
 * dipendere dal loro ordine. Il carattere nullo, che il database non accetta, viene tolto.
 */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (typeof v === 'string') return v.includes('\u0000') ? v.replaceAll('\u0000', '') : v;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const sorted: Row = {};
      for (const k of Object.keys(v).sort()) sorted[k] = (v as Row)[k];
      return sorted;
    }
    return v;
  });
}

/** Impronta di 53 bit (cyrb53): serve a vedere se una riga è cambiata, non a proteggerla. */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
