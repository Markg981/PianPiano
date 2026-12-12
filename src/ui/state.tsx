import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { Suggestion } from '../adaptive/rules';
import { Synth } from '../audio/synth';
import { libraryPieceFromImported, loadPacks, type LibraryPiece } from '../content/packs';
import type { AttemptResult } from '../engine/types';
import { instrumentRange, type InstrumentProfile } from '../instruments/profile';
import { browserMidiProvider } from '../midi/access';
import { NoteInputHub } from '../midi/input';
import { MidiManager, type MidiState } from '../midi/manager';
import type { KeyRange } from '../music/range';
import { Repository, createProfile as buildProfile, type NewProfileInput } from '../storage/repository';
import type {
  AttemptRecord,
  AttemptTargetKind,
  ImportedPiece,
  LearnerProfile,
  LessonProgress,
  PieceProgress,
} from '../storage/types';

export type Route =
  | { name: 'dashboard' }
  | { name: 'lessons' }
  | { name: 'lesson'; id: string }
  | { name: 'library' }
  | { name: 'practice'; pieceId: string; preset?: Suggestion['action'] }
  | { name: 'progress' }
  | { name: 'instrument' }
  | { name: 'settings' }
  | { name: 'onboarding' }
  | { name: 'assessment' };

// Un solo ingresso note, un solo gestore MIDI e un solo sintetizzatore per tutta l'app.
const hub = new NoteInputHub();
const manager = new MidiManager(browserMidiProvider, hub);
const synth = new Synth();

const DEFAULT_RANGE: KeyRange = { lowest: 36, highest: 96 };
const ATTEMPTS_IN_MEMORY = 200;

export interface AppContextValue {
  ready: boolean;
  error: string | null;
  repo: Repository | null;
  profiles: LearnerProfile[];
  profile: LearnerProfile | null;
  instruments: InstrumentProfile[];
  instrument: InstrumentProfile | null;
  range: KeyRange;
  lessonProgress: LessonProgress[];
  pieceProgress: PieceProgress[];
  attempts: AttemptRecord[];
  imported: ImportedPiece[];
  library: LibraryPiece[];
  packErrors: string[];
  hub: NoteInputHub;
  manager: MidiManager;
  synth: Synth;
  midi: MidiState;
  route: Route;
  navigate: (route: Route) => void;
  createProfile: (input: NewProfileInput) => Promise<LearnerProfile>;
  switchProfile: (id: string) => Promise<void>;
  updateProfile: (patch: Partial<LearnerProfile>) => Promise<void>;
  deleteProfile: (id: string) => Promise<void>;
  saveInstrument: (instrument: InstrumentProfile, makeActive?: boolean) => Promise<void>;
  setActiveInstrument: (id: string | null) => Promise<void>;
  deleteInstrument: (id: string) => Promise<void>;
  recordAttempt: (kind: AttemptTargetKind, targetId: string, title: string, result: AttemptResult) => Promise<void>;
  saveLessonProgress: (progress: LessonProgress) => Promise<void>;
  savePieceProgress: (progress: PieceProgress) => Promise<void>;
  saveImported: (piece: ImportedPiece) => Promise<void>;
  deleteImported: (id: string) => Promise<void>;
  reload: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp va usato dentro AppProvider');
  return value;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [repo, setRepo] = useState<Repository | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [profiles, setProfiles] = useState<LearnerProfile[]>([]);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [instruments, setInstruments] = useState<InstrumentProfile[]>([]);
  const [lessonProgress, setLessonProgress] = useState<LessonProgress[]>([]);
  const [pieceProgress, setPieceProgress] = useState<PieceProgress[]>([]);
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [imported, setImported] = useState<ImportedPiece[]>([]);
  const [route, setRoute] = useState<Route>({ name: 'dashboard' });

  const repoRef = useRef<Repository | null>(null);
  const profileRef = useRef<LearnerProfile | null>(null);
  const loadToken = useRef(0);
  const keySoundRef = useRef(false);

  const midi = useSyncExternalStore(manager.subscribe, manager.getState);
  const packs = useMemo(() => loadPacks(), []);

  const profile = useMemo(() => profiles.find((p) => p.id === profileId) ?? null, [profiles, profileId]);
  const instrument = useMemo(
    () => instruments.find((i) => i.id === profile?.activeInstrumentId) ?? null,
    [instruments, profile?.activeInstrumentId],
  );
  const range = useMemo<KeyRange>(() => (instrument ? instrumentRange(instrument) : DEFAULT_RANGE), [instrument]);
  const library = useMemo(() => [...packs.pieces, ...imported.map(libraryPieceFromImported)], [packs, imported]);

  useEffect(() => {
    profileRef.current = profile;
    keySoundRef.current = profile?.prefs.keySound ?? false;
  }, [profile]);

  const clearProfileData = useCallback(() => {
    loadToken.current++;
    setInstruments([]);
    setLessonProgress([]);
    setPieceProgress([]);
    setAttempts([]);
    setImported([]);
  }, []);

  const loadProfileData = useCallback(async (r: Repository, id: string) => {
    const token = ++loadToken.current;
    const [ins, lessons, pieces, att, imp] = await Promise.all([
      r.listInstruments(id),
      r.listLessonProgress(id),
      r.listPieceProgress(id),
      r.listAttempts(id, { limit: ATTEMPTS_IN_MEMORY }),
      r.listImported(id),
    ]);
    if (token !== loadToken.current) return;
    setInstruments(ins);
    setLessonProgress(lessons);
    setPieceProgress(pieces);
    setAttempts(att);
    setImported(imp);
  }, []);

  // Apertura dell'archivio locale.
  useEffect(() => {
    let alive = true;
    let opened: Repository | null = null;
    void (async () => {
      try {
        const r = await Repository.open();
        if (!alive) {
          r.close();
          return;
        }
        opened = r;
        const list = await r.listProfiles();
        const last = await r.getMeta<string>('lastProfileId');
        if (!alive) return;
        const current = list.find((p) => p.id === last) ?? list[0] ?? null;
        repoRef.current = r;
        setRepo(r);
        setProfiles(list);
        setProfileId(current?.id ?? null);
        profileRef.current = current;
        if (current) await loadProfileData(r, current.id);
        if (alive) setReady(true);
      } catch (e) {
        if (alive) setError(errorText(e));
      }
    })();
    return () => {
      alive = false;
      if (opened) opened.close();
      if (repoRef.current === opened) repoRef.current = null;
    };
  }, [loadProfileData]);

  // Preferenza di porta: quella salvata nello strumento attivo.
  useEffect(() => {
    manager.setPreference({ id: instrument?.portId ?? null, name: instrument?.portName ?? null });
  }, [instrument?.portId, instrument?.portName]);

  // Ricollegamento automatico solo se il permesso MIDI è già stato concesso in passato.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      try {
        const permissions = navigator.permissions;
        if (!permissions || typeof permissions.query !== 'function') return;
        const status = await permissions.query({ name: 'midi' as PermissionName });
        if (!cancelled && status.state === 'granted' && manager.getState().status === 'idle') void manager.connect();
      } catch {
        // Il browser non conosce il permesso "midi": si collega solo su richiesta dell'utente.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready]);

  // Suono dell'app: le note demo suonano sempre, quelle MIDI solo se richiesto nelle preferenze.
  useEffect(
    () =>
      hub.onNote((e) => {
        if (e.type === 'noteOn') {
          if (e.source === 'demo' || keySoundRef.current) {
            synth.ensure();
            synth.noteOn(e.midi, e.velocity);
          }
        } else {
          synth.noteOff(e.midi);
        }
      }),
    [],
  );

  const navigate = useCallback((next: Route) => {
    setRoute(next);
    window.scrollTo(0, 0);
  }, []);

  const need = (): Repository => {
    const r = repoRef.current;
    if (!r) throw new Error('Archivio locale non disponibile');
    return r;
  };

  const createProfile = useCallback(
    async (input: NewProfileInput) => {
      const r = need();
      const saved = await r.saveProfile(buildProfile(input));
      await r.setMeta('lastProfileId', saved.id);
      clearProfileData();
      profileRef.current = saved;
      setProfiles((list) => [...list.filter((p) => p.id !== saved.id), saved]);
      setProfileId(saved.id);
      return saved;
    },
    [clearProfileData],
  );

  const switchProfile = useCallback(
    async (id: string) => {
      const r = need();
      clearProfileData();
      setProfileId(id);
      await r.setMeta('lastProfileId', id);
      await loadProfileData(r, id);
      navigate({ name: 'dashboard' });
    },
    [clearProfileData, loadProfileData, navigate],
  );

  const updateProfile = useCallback(async (patch: Partial<LearnerProfile>) => {
    const current = profileRef.current;
    if (!current) return;
    const next: LearnerProfile = { ...current, ...patch, id: current.id };
    profileRef.current = next;
    setProfiles((list) => list.map((p) => (p.id === next.id ? next : p)));
    await need().saveProfile(next);
  }, []);

  const deleteProfile = useCallback(
    async (id: string) => {
      const r = need();
      await r.deleteProfile(id);
      const list = await r.listProfiles();
      setProfiles(list);
      if (profileRef.current?.id === id) {
        const next = list[0] ?? null;
        clearProfileData();
        profileRef.current = next;
        setProfileId(next?.id ?? null);
        if (next) {
          await r.setMeta('lastProfileId', next.id);
          await loadProfileData(r, next.id);
          navigate({ name: 'dashboard' });
        } else {
          navigate({ name: 'onboarding' });
        }
      }
    },
    [clearProfileData, loadProfileData, navigate],
  );

  const saveInstrument = useCallback(
    async (item: InstrumentProfile, makeActive = false) => {
      const saved = await need().saveInstrument(item);
      setInstruments((list) => (list.some((i) => i.id === saved.id) ? list.map((i) => (i.id === saved.id ? saved : i)) : [...list, saved]));
      if (makeActive) await updateProfile({ activeInstrumentId: saved.id });
    },
    [updateProfile],
  );

  const setActiveInstrument = useCallback(
    async (id: string | null) => {
      await updateProfile({ activeInstrumentId: id });
    },
    [updateProfile],
  );

  const deleteInstrument = useCallback(async (id: string) => {
    const current = profileRef.current;
    if (!current) return;
    const r = need();
    await r.deleteInstrument(current.id, id);
    setInstruments((list) => list.filter((i) => i.id !== id));
    const fresh = await r.getProfile(current.id);
    if (fresh) {
      profileRef.current = fresh;
      setProfiles((list) => list.map((p) => (p.id === fresh.id ? fresh : p)));
    }
  }, []);

  const recordAttempt = useCallback(async (kind: AttemptTargetKind, targetId: string, title: string, result: AttemptResult) => {
    const current = profileRef.current;
    if (!current) return;
    const record = await need().addAttempt({
      profileId: current.id,
      targetKind: kind,
      targetId,
      title,
      instrumentId: current.activeInstrumentId,
      result,
    });
    if (profileRef.current?.id !== record.profileId) return;
    setAttempts((list) => [record, ...list].slice(0, ATTEMPTS_IN_MEMORY));
  }, []);

  const saveLessonProgress = useCallback(async (progress: LessonProgress) => {
    await need().saveLessonProgress(progress);
    if (profileRef.current?.id !== progress.profileId) return;
    setLessonProgress((list) => [...list.filter((p) => p.lessonId !== progress.lessonId), progress]);
  }, []);

  const savePieceProgress = useCallback(async (progress: PieceProgress) => {
    await need().savePieceProgress(progress);
    if (profileRef.current?.id !== progress.profileId) return;
    setPieceProgress((list) => [...list.filter((p) => p.pieceId !== progress.pieceId), progress]);
  }, []);

  const saveImported = useCallback(async (piece: ImportedPiece) => {
    await need().saveImported(piece);
    if (profileRef.current?.id !== piece.profileId) return;
    setImported((list) => [piece, ...list.filter((p) => p.id !== piece.id)]);
  }, []);

  const deleteImported = useCallback(async (id: string) => {
    const current = profileRef.current;
    if (!current) return;
    await need().deleteImported(current.id, id);
    setImported((list) => list.filter((p) => p.id !== id));
  }, []);

  const reload = useCallback(async () => {
    const r = need();
    const list = await r.listProfiles();
    const last = await r.getMeta<string>('lastProfileId');
    const keep = profileRef.current?.id;
    const current = list.find((p) => p.id === keep) ?? list.find((p) => p.id === last) ?? list[0] ?? null;
    clearProfileData();
    profileRef.current = current;
    setProfiles(list);
    setProfileId(current?.id ?? null);
    if (current) {
      await r.setMeta('lastProfileId', current.id);
      await loadProfileData(r, current.id);
    }
  }, [clearProfileData, loadProfileData]);

  const value: AppContextValue = {
    ready,
    error,
    repo,
    profiles,
    profile,
    instruments,
    instrument,
    range,
    lessonProgress,
    pieceProgress,
    attempts,
    imported,
    library,
    packErrors: packs.errors,
    hub,
    manager,
    synth,
    midi,
    route,
    navigate,
    createProfile,
    switchProfile,
    updateProfile,
    deleteProfile,
    saveInstrument,
    setActiveInstrument,
    deleteInstrument,
    recordAttempt,
    saveLessonProgress,
    savePieceProgress,
    saveImported,
    deleteImported,
    reload,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
