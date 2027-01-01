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
import { takeMailLink } from '../account/link';
import { AccountManager, type AccountState } from '../account/manager';
import { mergeProfiles } from '../account/merge';
import type { Suggestion } from '../adaptive/rules';
import { Synth } from '../audio/synth';
import { libraryPieceFromImported, loadPacks, type LibraryPiece } from '../content/packs';
import type { AttemptResult } from '../engine/types';
import { instrumentRange, type InstrumentProfile } from '../instruments/profile';
import { normalizeLatency, type LatencyPath, type LatencySettings } from '../engine/latency';
import { LedClient } from '../leds/client';
import { defaultLedSettings, type LedSettings } from '../leds/frame';
import { browserMicProvider } from '../mic/capture';
import { MicManager, type MicState } from '../mic/manager';
import { defaultMicSettings, normalizeMicSettings, type MicSettings } from '../mic/settings';
import { browserMidiProvider } from '../midi/access';
import { NoteInputHub } from '../midi/input';
import { MidiManager, type MidiState } from '../midi/manager';
import { localDay, type DailyKind } from '../training/daily';
import type { KeyRange } from '../music/range';
import { MAX_RECORDINGS_PER_PROFILE, Repository, createProfile as buildProfile, type NewProfileInput } from '../storage/repository';
import type {
  AttemptRecord,
  AttemptTargetKind,
  ImportedPiece,
  LearnerProfile,
  LessonProgress,
  PieceProgress,
  Recording,
  TrainingState,
} from '../storage/types';

import { setSpeechListener } from './kid/voice';
import { hashToRoute, routeToHash } from './routes';
import { screenAwake } from './wakeLock';
import { tr } from '../i18n';

export type TrainTab = 'sight' | 'ear' | 'technique' | 'accompany' | 'dynamics' | 'rhythm' | 'lights' | 'theory' | 'cold' | 'recordings';

export type Route =
  | { name: 'dashboard' }
  | { name: 'lessons' }
  | { name: 'lesson'; id: string }
  | { name: 'library' }
  | { name: 'practice'; pieceId: string; preset?: Suggestion['action'] }
  | { name: 'learn'; pieceId: string }
  | { name: 'review' }
  | { name: 'train'; tab?: TrainTab; pieceId?: string }
  | { name: 'progress' }
  | { name: 'instrument' }
  | { name: 'settings' }
  | { name: 'about' }
  | { name: 'account' }
  | { name: 'onboarding' }
  | { name: 'assessment' };

// Un solo ingresso note, un solo gestore MIDI, un solo ascolto dal microfono e un solo sintetizzatore per tutta l'app.
const hub = new NoteInputHub();
const manager = new MidiManager(browserMidiProvider, hub);
const synth = new Synth();
// Il microfono usa lo stesso orologio audio dei suoni dell'app: così sa quando è l'app a suonare.
const micManager = new MicManager(browserMicProvider, hub, () => synth.ensure());
synth.onOutput = (sound) => micManager.appSound(sound);
setSpeechListener((speaking) => (speaking ? micManager.holdMute('voice', 30_000) : micManager.releaseMute('voice')));
const ledClient = new LedClient();
const accountManager = new AccountManager();
/** Il ritorno da un link ricevuto per email si legge subito, prima che l'app guardi l'indirizzo. */
const mailLink = typeof window === 'undefined' ? null : takeMailLink();
/** La striscia è collegata a questo computer, non all'allievo: vale per tutti i profili. */
const LED_META = 'ledSettings';
/** Anche il microfono è di questo dispositivo. */
const MIC_META = 'micSettings';
/** Il ritardo dipende da altoparlanti e ingresso di questo dispositivo. */
const LATENCY_META = 'latency';
const DAYS_KEPT = 200;

/**
 * Il primo tocco o tasto premuto nella pagina: prima di allora il browser non lascia partire
 * l'audio, quindi nemmeno l'ascolto dal microfono.
 */
const firstGesture: Promise<void> =
  typeof window === 'undefined'
    ? Promise.resolve()
    : new Promise((resolve) => {
        const done = () => {
          window.removeEventListener('pointerdown', done, true);
          window.removeEventListener('keydown', done, true);
          resolve();
        };
        window.addEventListener('pointerdown', done, true);
        window.addEventListener('keydown', done, true);
      });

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
  recordings: Recording[];
  library: LibraryPiece[];
  packErrors: string[];
  hub: NoteInputHub;
  manager: MidiManager;
  synth: Synth;
  accountManager: AccountManager;
  /** Account facoltativo e stato della sincronizzazione. */
  account: AccountState;
  leds: LedSettings;
  ledClient: LedClient;
  updateLeds: (patch: Partial<LedSettings>) => Promise<void>;
  midi: MidiState;
  micManager: MicManager;
  /** Stato dell'ascolto dal microfono. */
  mic: MicState;
  micSettings: MicSettings;
  updateMic: (patch: Partial<MicSettings>) => Promise<void>;
  /** Ritardo misurato per ogni strada da cui arrivano le note, e quello che vale adesso. */
  latency: LatencySettings;
  latencyPath: LatencyPath;
  updateLatency: (path: LatencyPath, ms: number | null) => Promise<void>;
  /** L'app sente lo strumento vero: tastiera collegata col cavo oppure microfono in ascolto. */
  hears: boolean;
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
  saveRecording: (recording: Recording) => Promise<void>;
  deleteRecording: (id: string) => Promise<void>;
  /** Aggiorna i livelli di allenamento; segna anche che oggi si è suonato. */
  updateTraining: (patch: Partial<TrainingState>) => Promise<void>;
  /** Spunta una voce della sessione del giorno, se c'è. Lezioni e brani contano solo se sono quelli proposti. */
  completeDaily: (kind: DailyKind, targetId?: string) => void;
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
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [savedLeds, setSavedLeds] = useState<Partial<LedSettings>>({});
  const savedLedsRef = useRef<Partial<LedSettings>>({});
  const [micSettings, setMicSettings] = useState<MicSettings>(defaultMicSettings);
  const micSettingsRef = useRef(micSettings);
  const [latency, setLatency] = useState<LatencySettings>({});
  const latencyRef = useRef<LatencySettings>({});
  const [route, setRoute] = useState<Route>(() => hashToRoute(window.location.hash) ?? { name: 'dashboard' });

  const repoRef = useRef<Repository | null>(null);
  const profileRef = useRef<LearnerProfile | null>(null);
  const loadToken = useRef(0);
  const keySoundRef = useRef(false);
  /** Quante volte il profilo attivo è stato modificato dall'app: vedi `absorb`. */
  const profileWrites = useRef(0);

  const midi = useSyncExternalStore(manager.subscribe, manager.getState);
  const mic = useSyncExternalStore(micManager.subscribe, micManager.getState);
  const account = useSyncExternalStore(accountManager.subscribe, accountManager.getState);
  const packs = useMemo(() => loadPacks(), []);

  const profile = useMemo(() => profiles.find((p) => p.id === profileId) ?? null, [profiles, profileId]);
  const instrument = useMemo(
    () => instruments.find((i) => i.id === profile?.activeInstrumentId) ?? null,
    [instruments, profile?.activeInstrumentId],
  );
  const range = useMemo<KeyRange>(() => (instrument ? instrumentRange(instrument) : DEFAULT_RANGE), [instrument]);
  const library = useMemo(() => [...packs.pieces, ...imported.map(libraryPieceFromImported)], [packs, imported]);

  const leds = useMemo<LedSettings>(() => ({ ...defaultLedSettings(range), ...savedLeds }), [range, savedLeds]);
  useEffect(() => ledClient.configure(leds.enabled ? leds.url : null, leds.ledCount, leds.code ?? ''), [leds.enabled, leds.url, leds.ledCount, leds.code]);

  useEffect(() => {
    profileRef.current = profile;
    keySoundRef.current = profile?.prefs.keySound ?? false;
  }, [profile]);

  // Timbro scelto nel profilo e campioni limitati all'estensione dello strumento.
  const soundKind = profile?.prefs.sound ?? 'piano';
  useEffect(() => synth.setSound(soundKind), [soundKind]);
  useEffect(() => synth.setRange(range.lowest, range.highest), [range.lowest, range.highest]);

  const clearProfileData = useCallback(() => {
    loadToken.current++;
    setInstruments([]);
    setLessonProgress([]);
    setPieceProgress([]);
    setAttempts([]);
    setImported([]);
    setRecordings([]);
  }, []);

  const loadProfileData = useCallback(async (r: Repository, id: string) => {
    const token = ++loadToken.current;
    const [ins, lessons, pieces, att, imp, rec] = await Promise.all([
      r.listInstruments(id),
      r.listLessonProgress(id),
      r.listPieceProgress(id),
      r.listAttempts(id, { limit: ATTEMPTS_IN_MEMORY }),
      r.listImported(id),
      r.listRecordings(id),
    ]);
    if (token !== loadToken.current) return;
    setInstruments(ins);
    setLessonProgress(lessons);
    setPieceProgress(pieces);
    setAttempts(att);
    setImported(imp);
    setRecordings(rec);
  }, []);

  /**
   * Porta nell'app ciò che la sincronizzazione ha scritto nell'archivio, senza svuotare le
   * schermate: si può essere nel mezzo di un brano.
   */
  const absorb = useCallback(async () => {
    const r = repoRef.current;
    if (!r) return;
    const writes = profileWrites.current;
    const list = await r.listProfiles();
    const last = await r.getMeta<string>('lastProfileId');
    const before = profileRef.current;
    let current = list.find((p) => p.id === before?.id) ?? list.find((p) => p.id === last) ?? list[0] ?? null;
    // Una modifica fatta proprio adesso non era ancora nell'elenco letto: si unisce invece di perderla.
    if (current && before && current.id === before.id && writes !== profileWrites.current) {
      current = await r.saveProfile(mergeProfiles({ ...before, updatedAt: Date.now() }, current));
    }
    profileRef.current = current;
    setProfiles(list.map((p) => (p.id === current?.id ? current : p)));
    setProfileId(current?.id ?? null);
    if (!current) return clearProfileData();
    if (current.id !== before?.id) {
      clearProfileData();
      await r.setMeta('lastProfileId', current.id);
    }
    await loadProfileData(r, current.id);
  }, [clearProfileData, loadProfileData]);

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
        const ledMeta = await r.getMeta<Partial<LedSettings>>(LED_META);
        const micMeta = await r.getMeta<Partial<MicSettings>>(MIC_META);
        const latencyMeta = normalizeLatency(await r.getMeta<unknown>(LATENCY_META));
        if (!alive) return;
        savedLedsRef.current = ledMeta ?? {};
        setSavedLeds(savedLedsRef.current);
        latencyRef.current = latencyMeta;
        setLatency(latencyMeta);
        micSettingsRef.current = normalizeMicSettings(micMeta);
        setMicSettings(micSettingsRef.current);
        const current = list.find((p) => p.id === last) ?? list[0] ?? null;
        repoRef.current = r;
        setRepo(r);
        setProfiles(list);
        setProfileId(current?.id ?? null);
        profileRef.current = current;
        if (current) await loadProfileData(r, current.id);
        if (!alive) return;
        setReady(true);
        void accountManager.start(r, absorb, mailLink).catch(() => undefined);
      } catch (e) {
        if (alive) setError(errorText(e));
      }
    })();
    return () => {
      alive = false;
      accountManager.stop();
      if (opened) opened.close();
      if (repoRef.current === opened) repoRef.current = null;
    };
  }, [loadProfileData, absorb]);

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

  // Microfono: impostazioni di ascolto ed estensione dello strumento.
  useEffect(() => {
    micManager.configure({
      sensitivity: micSettings.sensitivity,
      headphones: micSettings.headphones,
      deviceId: micSettings.deviceId,
      tuningCents: micSettings.tuningCents,
      lowest: range.lowest,
      highest: range.highest,
    });
  }, [micSettings.sensitivity, micSettings.headphones, micSettings.deviceId, micSettings.tuningCents, range.lowest, range.highest]);

  // Il microfono ascolta solo se è stato scelto e non c'è una tastiera collegata col cavo:
  // altrimenti ogni nota arriverebbe due volte.
  const micWanted = ready && micSettings.enabled && !midi.connected;
  useEffect(() => {
    if (!micWanted) {
      micManager.stop();
      return;
    }
    let cancelled = false;
    void firstGesture.then(() => {
      if (!cancelled) void micManager.start();
    });
    return () => {
      cancelled = true;
    };
  }, [micWanted]);

  // Suono dell'app: le note demo suonano sempre, quelle MIDI solo se richiesto nelle preferenze.
  // Quelle sentite dal microfono mai: lo strumento ha già suonato, e l'app sentirebbe se stessa.
  useEffect(
    () =>
      hub.onNote((e) => {
        if (e.type === 'noteOn') {
          screenAwake.note();
          if (e.source === 'demo' || (e.source === 'midi' && keySoundRef.current)) {
            synth.ensure();
            synth.noteOn(e.midi, e.velocity);
          }
        } else {
          synth.noteOff(e.midi);
        }
      }),
    [],
  );

  const routeRef = useRef(route);
  routeRef.current = route;
  const navigate = useCallback((next: Route) => {
    const from = routeRef.current.name;
    setRoute(next);
    // Una voce di cronologia per schermata: il tasto Indietro del browser torna a quella di prima.
    // Le schermate di passaggio (nuovo profilo, valutazione) non ci restano: finite quelle, Indietro
    // non deve riportare un bambino sul modulo del profilo.
    const hash = routeToHash(next);
    if ((window.location.hash || '#/') !== hash) {
      const passing = from === 'onboarding' || from === 'assessment';
      window.history[passing ? 'replaceState' : 'pushState'](null, '', hash);
    }
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(hashToRoute(window.location.hash) ?? { name: 'dashboard' });
    // «hashchange» copre anche l'indirizzo modificato a mano nella barra del browser.
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('hashchange', onPop);
    };
  }, []);

  const need = (): Repository => {
    const r = repoRef.current;
    if (!r) throw new Error(tr('Archivio locale non disponibile'));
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
    profileWrites.current++;
    setProfiles((list) => list.map((p) => (p.id === next.id ? next : p)));
    await need().saveProfile(next);
  }, []);

  const updateTraining = useCallback(
    async (patch: Partial<TrainingState>) => {
      const old = profileRef.current?.training ?? {};
      const today = localDay(Date.now());
      const days = old.days?.[0] === today ? old.days : [today, ...(old.days ?? [])].slice(0, DAYS_KEPT);
      await updateProfile({ training: { ...old, days, ...patch } });
    },
    [updateProfile],
  );

  const completeDaily = useCallback(
    (kind: DailyKind, targetId?: string) => {
      const daily = profileRef.current?.training?.daily;
      if (!daily || daily.day !== localDay(Date.now())) return;
      const item = daily.items.find((i) => i.kind === kind);
      if (!item || daily.done.includes(item.id)) return;
      const wanted = 'pieceId' in item.target ? item.target.pieceId : 'id' in item.target ? item.target.id : undefined;
      if (wanted !== undefined && wanted !== targetId) return;
      void updateTraining({ daily: { ...daily, done: [...daily.done, item.id] } });
    },
    [updateTraining],
  );

  const updateLeds = useCallback(async (patch: Partial<LedSettings>) => {
    savedLedsRef.current = { ...savedLedsRef.current, ...patch };
    setSavedLeds(savedLedsRef.current);
    await need().setMeta(LED_META, savedLedsRef.current);
  }, []);

  const updateMic = useCallback(async (patch: Partial<MicSettings>) => {
    micSettingsRef.current = { ...micSettingsRef.current, ...patch };
    setMicSettings(micSettingsRef.current);
    await need().setMeta(MIC_META, micSettingsRef.current);
  }, []);

  const updateLatency = useCallback(async (path: LatencyPath, ms: number | null) => {
    const next = { ...latencyRef.current };
    if (ms === null) delete next[path];
    else next[path] = ms;
    latencyRef.current = next;
    setLatency(next);
    await need().setMeta(LATENCY_META, next);
  }, []);

  // L'accordatura imparata ascoltando si conserva: alla prossima apertura si parte già da lì.
  useEffect(() => micManager.onTuning((cents) => void updateMic({ tuningCents: cents }).catch(() => undefined)), [updateMic]);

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
    await updateTraining({});
  }, [updateTraining]);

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

  const saveRecording = useCallback(async (recording: Recording) => {
    await need().saveRecording(recording);
    if (profileRef.current?.id !== recording.profileId) return;
    setRecordings((list) => [recording, ...list.filter((r) => r.id !== recording.id)].slice(0, MAX_RECORDINGS_PER_PROFILE));
  }, []);

  const deleteRecording = useCallback(async (id: string) => {
    const current = profileRef.current;
    if (!current) return;
    await need().deleteRecording(current.id, id);
    setRecordings((list) => list.filter((r) => r.id !== id));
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
    recordings,
    library,
    packErrors: packs.errors,
    hub,
    manager,
    synth,
    accountManager,
    account,
    leds,
    ledClient,
    updateLeds,
    midi,
    micManager,
    mic,
    micSettings,
    updateMic,
    latency,
    latencyPath: midi.connected ? 'midi' : mic.listening ? 'mic' : 'screen',
    updateLatency,
    hears: midi.connected || mic.listening,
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
    saveRecording,
    deleteRecording,
    updateTraining,
    completeDaily,
    reload,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
