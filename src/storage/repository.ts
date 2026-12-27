import { SESSION_DEFAULTS } from '../config';
import { localeInfo, tr } from '../i18n';
import type { AttemptResult } from '../engine/types';
import { newId } from '../instruments/profile';
import { openPianoDb, type PianoDatabase } from './db';
import type {
  AgeBand,
  AttemptRecord,
  AttemptTargetKind,
  Experience,
  Goal,
  ImportedPiece,
  InstrumentProfile,
  LearnerProfile,
  LessonProgress,
  PieceProgress,
  Recording,
} from './types';

export interface NewProfileInput {
  name: string;
  ageBand: AgeBand;
  experience: Experience;
  goal: Goal;
  minutesPerSession?: number;
}

const OWNED_STORES = ['instruments', 'lessonProgress', 'pieceProgress', 'attempts', 'importedPieces', 'recordings'] as const;
const DATA_STORES = ['profiles', ...OWNED_STORES] as const;
type DataStore = (typeof DATA_STORES)[number];
type Row = Record<string, unknown>;

/** Quanti tentativi conservare per profilo: i più vecchi vengono eliminati. */
export const MAX_ATTEMPTS_PER_PROFILE = 400;
export const MAX_RECORDINGS_PER_PROFILE = 100;

export function createProfile(input: NewProfileInput, now = Date.now()): LearnerProfile {
  const name = input.name.trim();
  return {
    id: newId('pro'),
    name: name || tr('Allievo'),
    ageBand: input.ageBand,
    experience: input.experience,
    goal: input.goal,
    minutesPerSession: input.minutesPerSession ?? SESSION_DEFAULTS[input.ageBand],
    startUnit: 0,
    // «Do Re Mi» o lettere, secondo l'uso della lingua scelta; si cambia dalle Impostazioni.
    naming: localeInfo().naming,
    prefs: { view: 'both', labels: 'names', showFingering: true, metronome: true, keySound: false },
    activeInstrumentId: null,
    assessment: null,
    favorites: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Accesso ai dati locali (IndexedDB). Ogni dato porta il `profileId` del proprietario:
 * i profili non vedono i dati degli altri e l'eliminazione di un profilo porta via solo i suoi.
 */
export class Repository {
  /** Avvisa a ogni scrittura fatta dall'app (non dalla sincronizzazione): serve agli account. */
  onWrite: (() => void) | null = null;

  private constructor(private readonly db: PianoDatabase) {}

  static async open(name?: string): Promise<Repository> {
    return new Repository(await openPianoDb(name));
  }

  close(): void {
    this.db.close();
  }

  /* ---- profili ---- */

  async listProfiles(): Promise<LearnerProfile[]> {
    const all = await this.db.getAll('profiles');
    return all.sort((a, b) => a.createdAt - b.createdAt);
  }

  getProfile(id: string): Promise<LearnerProfile | undefined> {
    return this.db.get('profiles', id);
  }

  async saveProfile(profile: LearnerProfile): Promise<LearnerProfile> {
    const saved = { ...profile, updatedAt: Date.now() };
    await this.db.put('profiles', saved);
    this.onWrite?.();
    return saved;
  }

  /** Elimina il profilo e tutti i dati che gli appartengono, in un'unica transazione. */
  async deleteProfile(id: string): Promise<void> {
    const tx = this.db.transaction(
      ['profiles', 'instruments', 'lessonProgress', 'pieceProgress', 'attempts', 'importedPieces', 'recordings', 'meta'],
      'readwrite',
    );
    await tx.objectStore('profiles').delete(id);
    for (const store of ['instruments', 'lessonProgress', 'pieceProgress', 'attempts', 'importedPieces', 'recordings'] as const) {
      const index = tx.objectStore(store).index('byProfile');
      let cursor = await index.openCursor(id);
      while (cursor) {
        await cursor.delete();
        cursor = await cursor.continue();
      }
    }
    const meta = tx.objectStore('meta');
    if ((await meta.get('lastProfileId')) === id) await meta.delete('lastProfileId');
    await tx.done;
    this.onWrite?.();
  }

  /* ---- strumenti ---- */

  async listInstruments(profileId: string): Promise<InstrumentProfile[]> {
    const all = await this.db.getAllFromIndex('instruments', 'byProfile', profileId);
    return all.sort((a, b) => a.createdAt - b.createdAt);
  }

  async saveInstrument(instrument: InstrumentProfile): Promise<InstrumentProfile> {
    await this.db.put('instruments', instrument);
    this.onWrite?.();
    return instrument;
  }

  /** Elimina uno strumento. Percorso, preferiti e progressi nei brani restano intatti. */
  async deleteInstrument(profileId: string, instrumentId: string): Promise<void> {
    const instrument = await this.db.get('instruments', instrumentId);
    if (!instrument || instrument.profileId !== profileId) return;
    await this.db.delete('instruments', instrumentId);
    this.onWrite?.();
    const profile = await this.getProfile(profileId);
    if (profile && profile.activeInstrumentId === instrumentId) {
      const rest = await this.listInstruments(profileId);
      await this.saveProfile({ ...profile, activeInstrumentId: rest[0]?.id ?? null });
    }
  }

  /** Cambia lo strumento attivo: tocca solo il riferimento nel profilo. */
  async setActiveInstrument(profileId: string, instrumentId: string | null): Promise<LearnerProfile | undefined> {
    const profile = await this.getProfile(profileId);
    if (!profile) return undefined;
    if (instrumentId !== null) {
      const instrument = await this.db.get('instruments', instrumentId);
      if (!instrument || instrument.profileId !== profileId) return profile;
    }
    return this.saveProfile({ ...profile, activeInstrumentId: instrumentId });
  }

  /* ---- progressi ---- */

  listLessonProgress(profileId: string): Promise<LessonProgress[]> {
    return this.db.getAllFromIndex('lessonProgress', 'byProfile', profileId);
  }

  async saveLessonProgress(progress: LessonProgress): Promise<void> {
    await this.db.put('lessonProgress', progress);
    this.onWrite?.();
  }

  listPieceProgress(profileId: string): Promise<PieceProgress[]> {
    return this.db.getAllFromIndex('pieceProgress', 'byProfile', profileId);
  }

  getPieceProgress(profileId: string, pieceId: string): Promise<PieceProgress | undefined> {
    return this.db.get('pieceProgress', [profileId, pieceId]);
  }

  async savePieceProgress(progress: PieceProgress): Promise<void> {
    await this.db.put('pieceProgress', progress);
    this.onWrite?.();
  }

  /* ---- tentativi ---- */

  async addAttempt(input: {
    profileId: string;
    targetKind: AttemptTargetKind;
    targetId: string;
    title: string;
    instrumentId: string | null;
    result: AttemptResult;
    at?: number;
  }): Promise<AttemptRecord> {
    const record: AttemptRecord = {
      id: newId('att'),
      profileId: input.profileId,
      targetKind: input.targetKind,
      targetId: input.targetId,
      title: input.title,
      instrumentId: input.instrumentId,
      at: input.at ?? Date.now(),
      result: input.result,
    };
    await this.db.put('attempts', record);
    await this.trimAttempts(input.profileId);
    this.onWrite?.();
    return record;
  }

  /** Tentativi del profilo, dal più recente. */
  async listAttempts(profileId: string, filter: { targetId?: string; limit?: number } = {}): Promise<AttemptRecord[]> {
    let all = await this.db.getAllFromIndex('attempts', 'byProfile', profileId);
    if (filter.targetId) all = all.filter((a) => a.targetId === filter.targetId);
    all.sort((a, b) => b.at - a.at);
    return filter.limit ? all.slice(0, filter.limit) : all;
  }

  private async trimAttempts(profileId: string): Promise<void> {
    const all = await this.db.getAllFromIndex('attempts', 'byProfile', profileId);
    if (all.length <= MAX_ATTEMPTS_PER_PROFILE) return;
    all.sort((a, b) => b.at - a.at);
    const tx = this.db.transaction('attempts', 'readwrite');
    for (const old of all.slice(MAX_ATTEMPTS_PER_PROFILE)) await tx.store.delete(old.id);
    await tx.done;
  }

  /* ---- brani importati ---- */

  async listImported(profileId: string): Promise<ImportedPiece[]> {
    const all = await this.db.getAllFromIndex('importedPieces', 'byProfile', profileId);
    return all.sort((a, b) => b.addedAt - a.addedAt);
  }

  async saveImported(piece: ImportedPiece): Promise<void> {
    await this.db.put('importedPieces', piece);
    this.onWrite?.();
  }

  async deleteImported(profileId: string, pieceId: string): Promise<void> {
    const piece = await this.db.get('importedPieces', pieceId);
    if (!piece || piece.profileId !== profileId) return;
    const tx = this.db.transaction(['importedPieces', 'pieceProgress'], 'readwrite');
    await tx.objectStore('importedPieces').delete(pieceId);
    await tx.objectStore('pieceProgress').delete([profileId, pieceId]);
    await tx.done;
    this.onWrite?.();
  }

  /* ---- registrazioni ---- */

  async listRecordings(profileId: string): Promise<Recording[]> {
    const all = await this.db.getAllFromIndex('recordings', 'byProfile', profileId);
    return all.sort((a, b) => b.at - a.at);
  }

  /** Salva e, oltre il limite, elimina le registrazioni più vecchie. */
  async saveRecording(recording: Recording): Promise<void> {
    await this.db.put('recordings', recording);
    for (const old of (await this.listRecordings(recording.profileId)).slice(MAX_RECORDINGS_PER_PROFILE)) {
      await this.db.delete('recordings', old.id);
    }
    this.onWrite?.();
  }

  async deleteRecording(profileId: string, id: string): Promise<void> {
    const found = await this.db.get('recordings', id);
    if (!found || found.profileId !== profileId) return;
    await this.db.delete('recordings', id);
    this.onWrite?.();
  }

  /* ---- varie ---- */

  async getMeta<T>(key: string): Promise<T | undefined> {
    return (await this.db.get('meta', key)) as T | undefined;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await this.db.put('meta', value, key);
  }

  async deleteMeta(key: string): Promise<void> {
    await this.db.delete('meta', key);
  }

  /* ---- account ---- */

  /** Tutte le righe di un archivio, di tutti i profili. */
  async allRows(store: DataStore): Promise<Row[]> {
    return (await this.db.getAll(store)) as unknown as Row[];
  }

  /** Letture e scritture della sincronizzazione, tutte insieme o nessuna. */
  async syncTransaction<T>(
    run: (tx: {
      get: (store: DataStore, key: string | [string, string]) => Promise<Row | undefined>;
      put: (store: DataStore, row: Row) => Promise<void>;
      delete: (store: DataStore, key: string | [string, string]) => Promise<void>;
      deleteProfile: (id: string) => Promise<void>;
    }) => Promise<T>,
  ): Promise<T> {
    const tx = this.db.transaction([...DATA_STORES], 'readwrite');
    const at = (store: DataStore) => tx.objectStore(store) as unknown as {
      get: (key: unknown) => Promise<Row | undefined>;
      put: (row: Row) => Promise<unknown>;
      delete: (key: unknown) => Promise<void>;
    };
    const result = await run({
      get: (store, key) => at(store).get(key),
      put: async (store, row) => void (await at(store).put(row)),
      delete: (store, key) => at(store).delete(key),
      deleteProfile: async (id) => {
        await at('profiles').delete(id);
        for (const store of OWNED_STORES) {
          for (const key of await tx.objectStore(store).index('byProfile').getAllKeys(id)) await at(store).delete(key);
        }
      },
    });
    await tx.done;
    return result;
  }

  /** Toglie le righe rimaste senza profilo: succede se il profilo è stato eliminato su un altro dispositivo. */
  async dropOrphans(): Promise<boolean> {
    const tx = this.db.transaction([...DATA_STORES], 'readwrite');
    const profiles = new Set(await tx.objectStore('profiles').getAllKeys());
    let dropped = false;
    for (const store of OWNED_STORES) {
      let cursor = await tx.objectStore(store).index('byProfile').openKeyCursor(null, 'nextunique');
      const lost: string[] = [];
      while (cursor) {
        if (!profiles.has(cursor.key as string)) lost.push(cursor.key as string);
        cursor = await cursor.continue();
      }
      for (const id of lost) {
        for (const key of await tx.objectStore(store).index('byProfile').getAllKeys(id)) {
          await (tx.objectStore(store) as unknown as { delete: (k: unknown) => Promise<void> }).delete(key);
          dropped = true;
        }
      }
    }
    await tx.done;
    return dropped;
  }

  /** Svuota profili e progressi di questo dispositivo; restano le impostazioni dei suoi apparecchi. */
  async clearData(): Promise<void> {
    const tx = this.db.transaction([...DATA_STORES, 'meta'], 'readwrite');
    for (const store of DATA_STORES) await tx.objectStore(store).clear();
    await tx.objectStore('meta').delete('lastProfileId');
    await tx.done;
  }

  /** Tutti i dati di tutti i profili (per l'esportazione). */
  async dumpAll(): Promise<{
    profiles: LearnerProfile[];
    instruments: InstrumentProfile[];
    lessonProgress: LessonProgress[];
    pieceProgress: PieceProgress[];
    attempts: AttemptRecord[];
    importedPieces: ImportedPiece[];
    recordings: Recording[];
  }> {
    const [profiles, instruments, lessonProgress, pieceProgress, attempts, importedPieces, recordings] = await Promise.all([
      this.db.getAll('profiles'),
      this.db.getAll('instruments'),
      this.db.getAll('lessonProgress'),
      this.db.getAll('pieceProgress'),
      this.db.getAll('attempts'),
      this.db.getAll('importedPieces'),
      this.db.getAll('recordings'),
    ]);
    return { profiles, instruments, lessonProgress, pieceProgress, attempts, importedPieces, recordings };
  }

  /**
   * Scrive un insieme di dati già validato. Con `replace` i dati presenti vengono prima
   * eliminati; altrimenti i record con lo stesso identificatore vengono sovrascritti.
   */
  async writeAll(
    data: {
      profiles: LearnerProfile[];
      instruments: InstrumentProfile[];
      lessonProgress: LessonProgress[];
      pieceProgress: PieceProgress[];
      attempts: AttemptRecord[];
      importedPieces: ImportedPiece[];
      /** Assente nei file esportati prima delle registrazioni. */
      recordings?: Recording[];
    },
    replace: boolean,
  ): Promise<void> {
    const stores = ['profiles', 'instruments', 'lessonProgress', 'pieceProgress', 'attempts', 'importedPieces', 'recordings'] as const;
    const tx = this.db.transaction([...stores, 'meta'], 'readwrite');
    if (replace) {
      for (const s of stores) await tx.objectStore(s).clear();
      await tx.objectStore('meta').delete('lastProfileId');
    }
    for (const p of data.profiles) await tx.objectStore('profiles').put(p);
    for (const i of data.instruments) await tx.objectStore('instruments').put(i);
    for (const l of data.lessonProgress) await tx.objectStore('lessonProgress').put(l);
    for (const p of data.pieceProgress) await tx.objectStore('pieceProgress').put(p);
    for (const a of data.attempts) await tx.objectStore('attempts').put(a);
    for (const p of data.importedPieces) await tx.objectStore('importedPieces').put(p);
    for (const r of data.recordings ?? []) await tx.objectStore('recordings').put(r);
    await tx.done;
    this.onWrite?.();
  }
}
