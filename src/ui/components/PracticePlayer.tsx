import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { Suggestion } from '../../adaptive/rules';
import { previewEvents } from '../../audio/synth';
import { MIC_CONFIG, PRACTICE_CONFIG } from '../../config';
import { clickUnit, isAccent } from '../../engine/metronome';
import { clampBpm, PracticeSession } from '../../engine/session';
import { systemClock } from '../../engine/types';
import type { AttemptResult, GuideView, PracticeMode, RetryPassage } from '../../engine/types';
import { buildFrame, ledsForKey } from '../../leds/frame';
import { fingeringPlan, handPoses } from '../../music/fingering';
import type { HandSelection, PracticeStep, Score } from '../../music/model';
import { writtenBeat } from '../../music/form';
import { scoreToMusicXml } from '../../music/musicxml/serialize';
import { keyName, midiName, midiNameWithOctave, mod, referenceTonic } from '../../music/pitch';
import { hasBothHands, measureAt, midiRangeOf, stepIndexAtOrBefore } from '../../music/timeline';
import type { MeasureLoop } from '../../music/timeline';
import { transposeLabel } from '../../music/transpose';
import type { KeyLabelMode, PracticePrefs } from '../../storage/types';
import { HANDS_LABELS, KEY_LABEL_MODES, MODE_LABELS, VIEW_LABELS } from '../labels';
import { useApp } from '../state';
import { newId } from '../../instruments/profile';
import { AIDS, aidView, HINT_AFTER_MS, type AidLevel } from '../../training/aids';
import { backingFor, measureChords, type Chord, type MelodyNote } from '../../training/harmony';
import { chordName } from '../../training/technique';
import type { PieceLights } from '../../training/lights';
import { Recorder, recordingEvents } from '../../training/recorder';
import { ResultPanel } from './ResultPanel';
import { ScoreView } from './ScoreView';
import { demoKeyLetters } from '../../midi/demo';
import { useDemoKeys } from './useDemoKeys';
import { useFocusMode, useShortScreen } from '../useFocusMode';
import { useScreenAwake } from '../wakeLock';
import { VirtualKeyboard } from './VirtualKeyboard';
import type { ExpectedKey } from './VirtualKeyboard';
import { handLetter, localeInfo, tr } from '../../i18n';

export interface PlayerInitial {
  mode?: PracticeMode;
  view?: GuideView;
  hands?: HandSelection;
  bpm?: number;
  loop?: MeasureLoop | null;
  labels?: KeyLabelMode;
  aid?: AidLevel;
  backing?: boolean;
  /** Percorso con le luci: quando si accende la striscia. Sostituisce la scelta degli aiuti. */
  lights?: PieceLights;
}

export interface Props {
  score: Score;
  title: string;
  initial?: PlayerInitial;
  /** Esercizi di lezione: la modalità è fissata dall'esercizio. */
  lockMode?: boolean;
  /** Esercizi di solo ritmo: vale qualunque tasto. */
  anyPitch?: boolean;
  allowScore?: boolean;
  /** Salva nel profilo le preferenze di guida scelte qui (vista, etichette, dita, metronomo). */
  persistPrefs?: boolean;
  suggestionsFor?: (result: AttemptResult) => Suggestion[];
  onResult?: (result: AttemptResult) => void;
  /** La luce si è accesa perché chi suona si è fermato. */
  onLightHelp?: () => void;
  footer?: ReactNode;
  /** Spartito da mostrare quando si suona in un'altra ottava: stesse note e stessi tempi di `score`. */
  written?: Score;
  /** Accordi noti in partenza: se mancano si ricavano dalle note. */
  chords?: Array<Chord | null>;
  /** Tema suonato dall'app mentre tu accompagni («A tempo»). */
  melody?: MelodyNote[];
  /** Brano a cui legare la registrazione. */
  pieceId?: string;
  /**
   * Versione per i bambini: solo avvio, ascolto, velocità e mani. Niente statistiche:
   * il risultato arriva a `onResult` e lo festeggia chi ospita il lettore.
   */
  simple?: boolean;
}

const FALLBACK_PREFS: PracticePrefs = {
  view: 'both',
  labels: 'names',
  showFingering: true,
  metronome: true,
  keySound: false,
};

const MAJOR_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_OFFSETS = [0, 2, 3, 5, 7, 8, 10];
/** Anticipo con cui i clic del metronomo vengono messi in coda sull'orologio audio. */
const CLICK_LOOKAHEAD_MS = 180;
const CLICK_LATE_TOLERANCE_MS = 60;

function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Schermata di pratica: una sola sessione musicale (`PracticeSession`) alimenta sia i tasti
 * illuminati sia il cursore dello spartito. Cambiare guida chiama solo `session.setView`,
 * che non tocca posizione, loop o tempo.
 */
export function PracticePlayer({
  score,
  title,
  initial,
  lockMode,
  anyPitch,
  allowScore,
  persistPrefs,
  suggestionsFor,
  onResult,
  onLightHelp,
  footer,
  written,
  chords: givenChords,
  melody,
  pieceId,
  simple,
}: Props) {
  const { hub, manager, micManager, mic, micSettings, hears, synth, midi, profile, range, latency, latencyPath, updateProfile, leds, ledClient, saveRecording } = useApp();
  const prefs = profile?.prefs ?? FALLBACK_PREFS;
  const naming = profile?.naming ?? localeInfo().naming;
  const letters = demoKeyLetters();
  const canScore = allowScore !== false && (score.origin !== 'midi' || score.notated === true);
  const twoHands = useMemo(() => hasBothHands(score), [score]);

  const session = useMemo(
    () =>
      new PracticeSession(score, {
        clock: systemClock,
        mode: initial?.mode ?? 'wait',
        view: canScore ? (initial?.view ?? prefs.view) : 'keys',
        hands: twoHands ? (initial?.hands ?? 'both') : 'both',
        bpm: initial?.bpm,
        loop: initial?.loop ?? null,
        anyPitch,
      }),
    // Le impostazioni iniziali valgono solo alla creazione: dopo, la sessione è la fonte di verità.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [score, anyPitch],
  );
  const xml = useMemo(() => (canScore ? scoreToMusicXml(written ?? score) : null), [canScore, score, written]);
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);

  const [labels, setLabels] = useState<KeyLabelMode>(initial?.labels ?? prefs.labels);
  const [showFingering, setShowFingering] = useState(prefs.showFingering);
  const [showHands, setShowHands] = useState(prefs.showHands !== false);
  const [metronome, setMetronome] = useState(prefs.metronome);
  const maxAid: AidLevel = canScore ? 3 : 1;
  const [aidChoice, setAid] = useState<AidLevel>(initial?.aid ?? (persistPrefs ? prefs.aid : undefined) ?? 0);
  const aid = (anyPitch ? 0 : Math.min(aidChoice, maxAid)) as AidLevel;
  const aidRef = useRef(aid);
  aidRef.current = aid;
  const lights = initial?.lights;
  const hasAids = !lights && !simple && !anyPitch && (!lockMode || initial?.aid !== undefined);
  const [backingChoice, setBacking] = useState(initial?.backing ?? (persistPrefs ? prefs.backing : undefined) ?? false);
  // Con il microfono e gli altoparlanti la base coprirebbe lo strumento: si può usare solo in cuffia.
  const micOnSpeakers = mic.listening && !micSettings.headphones;
  const backing = backingChoice && !micOnSpeakers;
  const backingRef = useRef(backing);
  backingRef.current = backing;
  const [wholeKeyboard, setWholeKeyboard] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [previewing, setPreviewing] = useState(false);
  /** Passo che si sta ascoltando in «Guarda e ascolta»: tasti, mani, spartito e LED lo seguono. */
  const [heard, setHeard] = useState<PracticeStep | null>(null);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [emptyResult, setEmptyResult] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [flash, setFlash] = useState<number | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const [focus, toggleFocus] = useFocusMode(rootRef);
  // Di traverso sul telefono l'altezza è poca: spartito più piccolo e niente mani disegnate.
  const compact = useShortScreen() && focus;

  const metronomeRef = useRef(metronome);
  metronomeRef.current = metronome;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const onLightHelpRef = useRef(onLightHelp);
  onLightHelpRef.current = onLightHelp;
  const suggestionsForRef = useRef(suggestionsFor);
  suggestionsForRef.current = suggestionsFor;

  const running = snap.status === 'running' || snap.status === 'countin';
  const timedActive = snap.mode === 'timed' && running;
  const aids = lights
    ? // Nel percorso con le luci i tasti a schermo non si colorano mai: indica soltanto la striscia.
      { ...aidView(2, true), leds: lights !== 'none', hintWhenStuck: lights === 'stuck' || lights === 'bars' }
    : aidView(aid, leds.enabled);
  // Con pochi aiuti si legge: lo spartito c'è sempre. Senza tastiera vera i tasti servono per suonare.
  const showKeys = snap.view !== 'score' && (aids.keyboard || !hears);
  const showScore = (snap.view !== 'keys' || aid >= 2) && xml !== null;

  const savePrefs = (patch: Partial<PracticePrefs>, always = false) => {
    if (!profile || (!persistPrefs && !always)) return;
    void updateProfile({ prefs: { ...profile.prefs, ...patch } });
  };

  // ---- estensione mostrata -------------------------------------------------
  const pieceRange = useMemo(() => midiRangeOf(score, 'both') ?? { low: 60, high: 72 }, [score]);
  const display = useMemo(() => {
    let low = Math.floor(pieceRange.low / 12) * 12;
    let high = low + Math.max(24, Math.ceil((pieceRange.high - low + 1) / 12) * 12);
    if (wholeKeyboard) {
      low = Math.min(low, range.lowest);
      high = Math.max(high, range.highest);
    }
    return { low, high };
  }, [pieceRange, wholeKeyboard, range]);
  const outsideShown = display.low < range.lowest || display.high > range.highest;

  const handRange = useMemo(() => midiRangeOf(score, snap.hands) ?? pieceRange, [score, snap.hands, pieceRange]);
  const demoBase = useDemoKeys(hub, Math.floor(handRange.low / 12) * 12, display.low, display.high);

  // ---- cosa evidenziare: un'unica fonte (lo step della sessione) ------------
  // Con le mani cambiate o un loop la sessione rifà i passi: la diteggiatura si ricalcola solo allora.
  const steps = session.getSteps();
  const plan = useMemo(() => fingeringPlan(steps), [steps]);
  const shownStep = previewing ? heard : snap.status === 'finished' ? null : snap.step;
  const expected = useMemo(() => {
    const map = new Map<number, ExpectedKey>();
    if (!shownStep || shownStep.isRest) return map;
    const fingers = plan.get(shownStep.id) ?? {};
    for (const m of shownStep.midis) map.set(m, { hand: shownStep.hands[m] ?? null, finger: fingers[m] });
    return map;
  }, [shownStep, plan]);
  // Pochi aiuti: il tasto si colora solo se ci si ferma.
  const [stuckAt, setStuckAt] = useState<string | null>(null);
  const waitingOn = running && snap.mode === 'wait' && snap.step ? `${snap.passes}:${snap.step.id}` : null;
  useEffect(() => {
    if (!aids.hintWhenStuck || waitingOn === null) return;
    const id = window.setTimeout(() => {
      setStuckAt(waitingOn);
      onLightHelpRef.current?.();
    }, HINT_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [aids.hintWhenStuck, waitingOn]);
  const stuck = waitingOn !== null && stuckAt === waitingOn;
  const lit = previewing || aids.highlight || (stuck && !lights);
  const visibleKeys = useMemo(() => (lit ? expected : new Map<number, ExpectedKey>()), [lit, expected]);
  const poses = useMemo(
    () => (showHands && !compact && !anyPitch && (aids.hands || previewing) ? handPoses(steps, shownStep?.index ?? snap.step?.index ?? 0, plan) : undefined),
    [showHands, compact, anyPitch, aids.hands, previewing, steps, shownStep, snap.step, plan],
  );
  // Accordo incompleto: passata la finestra di tolleranza le note già premute non valgono più,
  // quindi il segno ✓ sui tasti sparisce e il messaggio invita a premerle insieme.
  const partialSeq = snap.mode === 'wait' && snap.registered.length > 0 ? (snap.feedback?.seq ?? 0) : null;
  const [staleSeq, setStaleSeq] = useState<number | null>(null);
  useEffect(() => {
    if (partialSeq === null) return;
    const id = window.setTimeout(() => setStaleSeq(partialSeq), PRACTICE_CONFIG.chordWindowMs);
    return () => window.clearTimeout(id);
  }, [partialSeq]);
  const chordStale = partialSeq !== null && staleSeq === partialSeq;
  const done = snap.mode === 'wait' && !chordStale && !previewing ? snap.registered : undefined;
  const next = useMemo(() => {
    if (previewing || !aids.highlight || snap.mode !== 'timed' || !snap.nextStep || snap.status === 'finished') return undefined;
    return snap.nextStep.midis.filter((m) => !expected.has(m));
  }, [previewing, aids.highlight, snap.mode, snap.nextStep, snap.status, expected]);
  const cursorBeat = (previewing ? heard?.onset : undefined) ?? snap.step?.onset ?? snap.positionBeat;
  const hasFingering = !anyPitch && plan.size > 0;
  const proposedFingering = useMemo(() => steps.some((s) => s.midis.some((m) => s.fingerings[m] === undefined)), [steps]);

  const effectiveLabels: KeyLabelMode = labels === 'degrees' && !score.key.reliable ? 'names' : labels;
  const refTonic = useMemo(() => referenceTonic(score.key, pieceRange.low), [score, pieceRange]);

  // ---- registrazione: ogni tentativo si può riascoltare ---------------------
  const [recorder] = useState(() => new Recorder());
  const [take, setTake] = useState<ReturnType<Recorder['take']> | null>(null);
  const [takeState, setTakeState] = useState<'idle' | 'playing' | 'saved'>('idle');
  useEffect(() => {
    // In «Aspetta che suoni» la prima nota può precedere l'avvio: si riparte da pronti.
    if (snap.status !== 'ready') return;
    recorder.start();
    setTake(null);
    setTakeState('idle');
  }, [snap.status, recorder]);

  // ---- accordi --------------------------------------------------------------
  const wantsChords = givenChords !== undefined || (backing && snap.mode === 'timed');
  const chords = useMemo(() => givenChords ?? (wantsChords ? measureChords(score) : null), [givenChords, wantsChords, score]);
  const band = useMemo(() => {
    if (!backing || !chords || snap.mode !== 'timed') return [];
    const events: Array<{ beat: number; sound: Parameters<typeof synth.backing>[0]; midis?: number[]; length?: number }> = [];
    score.measures.forEach((m) => events.push(...backingFor(score, chords, m.index)));
    for (const n of melody ?? []) events.push({ beat: n.beat, sound: 'melody', midis: [n.midi], length: n.length * 0.95 });
    return events.sort((a, b) => a.beat - b.beat);
  }, [backing, chords, score, melody, snap.mode, synth]);
  const bandRef = useRef(band);
  bandRef.current = band;

  // ---- ingresso note e connessione -----------------------------------------
  useEffect(() => {
    const offNote = hub.onNote((e) => {
      recorder.add(e);
      if (e.type === 'noteOn') session.handleNoteOn(e.midi, e.timeMs, e.source, e.velocity);
      else session.handleNoteOff(e.midi, e.timeMs, e.source);
    });
    const offConnection = manager.onConnectionChange((e) => {
      if (e === 'disconnected') session.handleDisconnect();
    });
    const offMic = micManager.onConnectionChange((e) => {
      if (e === 'disconnected') session.handleDisconnect();
    });
    return () => {
      offNote();
      offConnection();
      offMic();
    };
  }, [hub, manager, micManager, session, recorder]);

  // ---- microfono: le note arrivano con un attimo di ritardo, e conviene dirgli che cosa aspettarsi ----
  useEffect(() => session.setLatency(latency[latencyPath] ?? 0), [session, latency, latencyPath]);
  useScreenAwake('player', timedActive || previewing);
  useEffect(() => session.setInputLag(mic.listening ? MIC_CONFIG.inputLagMs : 0), [session, mic.listening]);
  useEffect(() => {
    if (!mic.listening) return;
    let told: string | null = null;
    const tell = () => {
      const expected = session.expectedNotes();
      const key = expected ? `${expected.any ? 'q' : ''}${expected.chords.map((c) => c.join(',')).join('|')}` : '';
      if (key === told) return;
      told = key;
      micManager.setExpected(expected);
    };
    tell();
    const off = session.subscribe(tell);
    // In «A tempo» le note attese cambiano con il passare del tempo, non solo quando si suona.
    const timer = window.setInterval(tell, 50);
    return () => {
      off();
      window.clearInterval(timer);
      micManager.setExpected(null);
    };
  }, [mic.listening, session, micManager]);

  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) return;
      const s = session.getSnapshot();
      if (s.mode === 'timed' && (s.status === 'running' || s.status === 'countin')) session.pause('user');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [session]);

  useEffect(
    () => () => {
      synth.stopPreview();
      synth.allOff();
    },
    [synth, session],
  );

  useEffect(() => {
    if (running) {
      synth.stopPreview();
      setPreviewing(false);
    }
  }, [running, synth]);

  // ---- "A tempo": avanzamento a ogni fotogramma e metronomo ------------------
  useEffect(() => {
    if (!timedActive) return;
    let raf = 0;
    let lastK: number | null = null;
    let lastPos = Number.NEGATIVE_INFINITY;
    // Base: `turned` conta i battiti dei giri già fatti, `queued` fin dove è già in coda.
    let turned = 0;
    let queued: number | null = null;
    const frame = () => {
      session.tick();
      const s = session.getSnapshot();
      if (s.status !== 'running' && s.status !== 'countin') return;
      const r = session.rangeBeats();
      const span = r.end - r.start;
      const unit = clickUnit(measureAt(score, r.start).timeSig);
      const pos = session.livePositionBeat();
      const beatMs = 60000 / s.bpm;
      if (lastK !== null && pos < lastPos - 0.5) {
        lastK -= Math.round(span / unit);
        turned += span;
      }
      lastPos = pos;
      const ahead = pos + CLICK_LOOKAHEAD_MS / beatMs;
      let k = lastK === null ? Math.ceil((pos - r.start) / unit - CLICK_LATE_TOLERANCE_MS / beatMs / unit) : lastK + 1;
      for (let guard = 0; guard < 16; guard++) {
        const g = r.start + k * unit;
        if (g > ahead) break;
        let musical = g;
        if (g >= r.end - 1e-6) {
          if (s.loop === null) break;
          musical = r.start + mod(g - r.start, span);
        }
        const ctxNow = synth.currentTime();
        if ((metronomeRef.current || (backingRef.current && g < r.start - 1e-6)) && ctxNow !== null) {
          synth.click(ctxNow + Math.max(0, ((g - pos) * beatMs) / 1000), isAccent(score, musical));
        }
        lastK = k;
        k += 1;
      }
      const until = turned + ahead;
      const since: number = queued ?? turned + pos - 0.05;
      const ctxNow = synth.currentTime();
      if (backingRef.current && ctxNow !== null) {
        for (const e of bandRef.current) {
          if (e.beat < r.start - 1e-6 || e.beat >= r.end - 1e-6) continue;
          for (const lap of s.loop === null ? [turned] : [turned, turned + span]) {
            const at = e.beat + lap;
            if (at <= since || at > until) continue;
            synth.backing(e.sound, ctxNow + Math.max(0, ((at - turned - pos) * beatMs) / 1000), e.midis, ((e.length ?? 0.2) * beatMs) / 1000);
          }
        }
      }
      queued = until;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      synth.stopBacking();
    };
  }, [timedActive, session, score, synth]);

  // ---- tasto sbagliato: segnale breve ---------------------------------------
  const feedbackSeq = snap.feedback?.seq;
  useEffect(() => {
    const fb = session.getSnapshot().feedback;
    if (!fb || (fb.kind !== 'wrong' && fb.kind !== 'extra') || fb.midi === undefined) return;
    setFlash(fb.midi);
    const t = window.setTimeout(() => setFlash(null), 700);
    return () => window.clearTimeout(t);
  }, [feedbackSeq, session]);

  // ---- «Guarda e ascolta»: il passo mostrato segue l'audio -------------------
  useEffect(() => {
    if (!previewing) {
      setHeard(null);
      return;
    }
    let raf = 0;
    const frame = () => {
      const f = followRef.current;
      if (f) {
        const beat = (f.from + (performance.now() - f.t0) / 1000) / f.secPerBeat;
        const now = beat * f.secPerBeat < f.to ? stepIndexAtOrBefore(steps, beat) : -1;
        const step = steps[now] ?? null;
        setHeard(step && step.onset * f.secPerBeat >= f.from - 1e-6 ? step : null);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [previewing, steps]);

  // ---- striscia LED: stessa scena della tastiera a schermo ------------------
  const strip = useSyncExternalStore(ledClient.subscribe, ledClient.getState);
  const firstOfBar = shownStep !== null && steps.find((s) => !s.isRest && s.measureIndex === shownStep.measureIndex)?.id === shownStep.id;
  const ledOn = previewing || !lights || lights === 'all' || (lights === 'bars' && firstOfBar) || ((lights === 'bars' || lights === 'stuck') && stuck);
  const ledFrame = useMemo(() => {
    if (anyPitch || (!aids.leds && !previewing)) return [];
    const following = shownStep && (!lights || lights === 'all' || previewing) ? steps.slice(shownStep.index + 1).find((s) => !s.isRest) : undefined;
    const upcoming = new Map<number, ExpectedKey>(following?.midis.map((m) => [m, { hand: following.hands[m] ?? null }]));
    return buildFrame({ expected: ledOn ? expected : new Map(), next: upcoming, done, wrong: flash }, range, leds);
  }, [anyPitch, aids.leds, previewing, lights, ledOn, shownStep, steps, expected, done, flash, range, leds]);
  const ledKey = useRef<{ step: string; midis: number[] }>({ step: '', midis: [] });
  useEffect(() => {
    if (!leds.enabled) return;
    if (ledFrame.length === 0) return ledClient.clear();
    const stepId = shownStep ? `${snap.passes}:${shownStep.id}` : '';
    const midis = ledOn ? [...expected.keys()] : [];
    const repeated = stepId !== ledKey.current.step ? midis.filter((m) => ledKey.current.midis.includes(m)) : [];
    ledKey.current = { step: stepId, midis };
    ledClient.show(ledFrame, repeated.flatMap((m) => ledsForKey(m, range, leds)));
  }, [leds, ledClient, ledFrame, ledOn, shownStep, expected, range, snap.passes]);
  useEffect(() => () => ledClient.clear(), [ledClient, leds.enabled]);

  // ---- fine del tentativo ---------------------------------------------------
  const finishedRef = useRef(false);
  useEffect(() => {
    if (snap.status === 'finished') {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const base = session.result();
      const r = base && !anyPitch ? { ...base, aid: aidRef.current } : base;
      const played = recorder.take(performance.now());
      setTake(played.notes.length ? played : null);
      setResult(r);
      setEmptyResult(r === null);
      if (r) {
        setSuggestions(suggestionsForRef.current?.(r) ?? []);
        onResultRef.current?.(r);
      }
    } else if (finishedRef.current) {
      finishedRef.current = false;
      setResult(null);
      setEmptyResult(false);
      setSuggestions([]);
    }
  }, [snap.status, session, anyPitch, recorder]);

  // ---- azioni ---------------------------------------------------------------
  const changeView = (view: GuideView) => {
    if (view !== 'keys' && !canScore) return;
    session.setView(view);
    savePrefs({ view });
  };

  const changeAid = (level: AidLevel) => {
    setAid(level);
    savePrefs({ aid: level });
  };

  const replayTake = () => {
    if (!take) return;
    if (takeState === 'playing') return synth.stopPreview();
    const back = takeState;
    if (synth.playNotes(recordingEvents(take), () => setTakeState((s) => (s === 'playing' ? back : s)))) setTakeState('playing');
  };
  const saveTake = () => {
    if (!take || !profile) return;
    synth.stopPreview();
    setTakeState('saved');
    void saveRecording({ id: newId('rec'), profileId: profile.id, pieceId: pieceId ?? null, title, at: Date.now(), ...take });
  };

  const toTop = () => rootRef.current?.scrollIntoView({ block: 'start' });

  const start = () => {
    synth.ensure();
    // Le note provate prima di partire non fanno parte dell'esecuzione.
    if (snap.status === 'ready') recorder.start();
    session.start();
  };

  const followRef = useRef<{ from: number; to: number; secPerBeat: number; t0: number } | null>(null);
  const listen = () => {
    if (previewing) {
      synth.stopPreview();
      setPreviewing(false);
      return;
    }
    synth.ensure();
    const r = session.rangeBeats();
    let fromBeat = snap.status === 'finished' ? r.start : Math.max(r.start, Math.min(snap.positionBeat, r.end));
    if (fromBeat >= r.end - 1e-6) fromBeat = r.start;
    const secPerBeat = 60 / snap.bpm;
    const from = fromBeat * secPerBeat;
    const to = r.end * secPerBeat;
    const events = previewEvents(score, snap.bpm, snap.hands)
      .filter((e) => e.startSec >= from - 1e-6 && e.startSec < to - 1e-6)
      .map((e) => ({ ...e, startSec: e.startSec - from }));
    if (events.length === 0) return;
    const started = synth.playNotes(events, () => setPreviewing(false));
    setPreviewing(started);
    if (started) followRef.current = { from, to, secPerBeat, t0: performance.now() + 80 };
  };

  const applyAction = (action: Suggestion['action']) => {
    if (action.mode && !lockMode) session.setMode(action.mode);
    if (action.hands && twoHands) session.setHands(action.hands);
    if (action.view) changeView(action.view);
    if (action.aid !== undefined) changeAid(action.aid);
    if (action.loop !== undefined) session.setLoop(action.loop);
    if (action.bpm !== undefined) session.setBpm(action.bpm);
    session.restart();
    toTop();
  };

  const practisePassage = (p: RetryPassage) => {
    session.setLoop({ start: p.startMeasure, end: p.endMeasure });
    session.setBpm(p.suggestedBpm);
    session.restart();
    toTop();
  };

  // ---- testi ----------------------------------------------------------------
  const measures = score.measures;
  // Con un Da Capo l'ultima battuta suonata non è l'ultima scritta: conta il numero più alto.
  const lastNumber = measures.reduce((max, m) => Math.max(max, m.number), 1);
  let statusText: string;
  if (snap.status === 'ready') statusText = tr('Pronto · battuta {0} di {1}', snap.measureNumber, lastNumber);
  else if (snap.status === 'countin') statusText = tr('Conteggio iniziale…');
  else if (snap.status === 'paused') statusText = tr('In pausa alla battuta {0}', snap.measureNumber);
  else if (snap.status === 'finished') statusText = tr('Tentativo concluso');
  else statusText = tr('Battuta {0} di {1}', snap.measureNumber, lastNumber);
  if (snap.loop && snap.status !== 'finished') {
    const a = measures[snap.loop.start]?.number ?? snap.loop.start + 1;
    const b = measures[snap.loop.end]?.number ?? snap.loop.end + 1;
    statusText += tr(' · loop {0}–{1}{2}', a, b, snap.passes > 0 ? tr(' (ripetizione {0})', snap.passes + 1) : '');
  }

  let todo = '';
  if (previewing) {
    todo = heard && !heard.isRest ? tr('Ascolta: {0}', heard.midis.map((m) => midiNameWithOctave(m, naming)).join(' · ')) : tr('Ascolta');
  } else if (snap.status !== 'finished' && snap.step) {
    if (snap.step.isRest) todo = tr('Pausa: aspetta, non serve premere nulla');
    else if (anyPitch) todo = tr('Premi un tasto qualsiasi sul battito');
    else if (!showScore && !lit) todo = tr('Suona a memoria');
    else if (!showKeys || !lit) todo = tr('Leggi la nota sullo spartito e suonala');
    else if (effectiveLabels === 'off') todo = tr('Da suonare: i tasti evidenziati');
    else todo = tr('Da suonare: {0}', snap.step.midis.map((m) => midiNameWithOctave(m, naming)).join(' · '));
  }

  let feedbackText = '';
  let feedbackClass = '';
  const fb = snap.feedback;
  if (fb && snap.status !== 'ready' && snap.status !== 'finished') {
    const played = fb.midi !== undefined ? midiName(fb.midi, naming) : tr('un altro tasto');
    if (snap.mode === 'wait') {
      if (fb.kind === 'wrong') {
        const wanted =
          snap.step && !snap.step.isRest ? snap.step.midis.map((m) => midiName(m, naming)).join(' + ') : '';
        feedbackText =
          showKeys && lit && effectiveLabels !== 'off' && wanted
            ? tr('Hai suonato {0}: qui serve {1}. Nessun problema, riprova.', played, wanted)
            : tr('Hai suonato {0}: non è la nota scritta. Riprova con calma.', played);
        feedbackClass = 'bad';
      } else if (fb.kind === 'ok') {
        const step = snap.step;
        const missing =
          step && !step.isRest && snap.registered.length > 0
            ? step.midis.filter((m) => !snap.registered.includes(m))
            : [];
        if (missing.length === 0) {
          feedbackText = tr('✓ Giusto');
          feedbackClass = 'good';
        } else if (chordStale) {
          // Le note giuste ma separate non completano l'accordo: nessun errore, solo un'indicazione.
          feedbackText = tr('Accordo: premi i tasti insieme, nello stesso momento.');
        } else if (showKeys && lit && effectiveLabels !== 'off') {
          feedbackText = tr('Accordo: manca ancora {0}.', missing.map((m) => midiName(m, naming)).join(' + '));
        } else {
          feedbackText = tr('Accordo: manca ancora qualche nota.');
        }
      }
    } else if (fb.kind === 'ok') {
      feedbackText = tr('✓ A tempo');
      feedbackClass = 'good';
    } else if (fb.kind === 'early') {
      feedbackText = tr('In anticipo: aspetta il clic');
      feedbackClass = 'bad';
    } else if (fb.kind === 'late') {
      feedbackText = tr('In ritardo: anticipa un poco');
      feedbackClass = 'bad';
    } else if (fb.kind === 'miss') {
      feedbackText = tr('Nota mancata: il cursore prosegue, riprendi dalla prossima');
      feedbackClass = 'bad';
    } else {
      feedbackText = anyPitch ? tr('Tocco in più') : tr('Nota in più o diversa ({0})', played);
      feedbackClass = 'bad';
    }
  }

  const degreeLegend = useMemo(() => {
    if (effectiveLabels !== 'degrees') return '';
    const offsets = score.key.mode === 'minor' ? MINOR_OFFSETS : MAJOR_OFFSETS;
    const flats = score.key.fifths < 0;
    return offsets.map((off, i) => `${i + 1} = ${midiName(refTonic + off, naming, flats)}`).join(', ');
  }, [effectiveLabels, score, refTonic, naming]);

  const measureOptions = measures.map((m, i) => (
    <option key={m.index} value={i}>
      {m.pass && m.pass > 1 ? tr('{0} ({1}ª volta)', m.number, m.pass) : m.number}
    </option>
  ));

  return (
    <section
      ref={rootRef}
      className={`player${snap.view === 'score' ? ' score-only' : ''}${focus ? ' focus' : ''}${snap.status === 'finished' ? ' done' : ''}`}
      aria-label={tr('Pratica: {0}', title)}
    >
      <div className="player-bar">
        <span className="player-status" role="status">
          {statusText}
        </span>
        {!hears && <span className="chip warn">{tr('Modalità demo')}</span>}
        {score.transposedBy !== 0 && <span className="chip">{tr('Versione trasposta: {0}', transposeLabel(score.transposedBy))}</span>}
        {focus ? (
          <button type="button" className="btn small ghost focus-toggle" aria-label={tr('Esci dallo schermo intero')} onClick={toggleFocus}>
            ✕
          </button>
        ) : (
          <button type="button" className="btn small ghost focus-toggle" onClick={toggleFocus}>
            {tr('Schermo intero')}
          </button>
        )}
      </div>

      {snap.pauseReason === 'disconnected' && (
        <div className="banner warn" role="alert">
          {micSettings.enabled && !midi.connected ? (
            <p>
              <strong>{tr('Microfono scollegato: pratica in pausa.')}</strong>{' '}
              {tr('La posizione è conservata (battuta {0}). Riaccendi il microfono dalla schermata «Tastiera» e premi «Riprendi», oppure continua con la tastiera virtuale.', snap.measureNumber)}
            </p>
          ) : (
            <p>
              <strong>{tr('Tastiera scollegata: pratica in pausa.')}</strong>{' '}
              {tr('La posizione è conservata (battuta {0}). Ricollega la tastiera e premi «Riprendi», oppure continua con la tastiera virtuale.', snap.measureNumber)}
            </p>
          )}
        </div>
      )}

      <div className="player-controls">
        <div className="group">
          {snap.status === 'ready' && (
            <button type="button" className="btn primary" onClick={start}>
              {tr('Avvia')}
            </button>
          )}
          {running && (
            <button type="button" className="btn primary" onClick={() => session.pause('user')}>
              {tr('Pausa')}
            </button>
          )}
          {snap.status === 'paused' && (
            <button type="button" className="btn primary" onClick={start}>
              {tr('Riprendi')}
            </button>
          )}
          {(snap.status === 'paused' || snap.status === 'finished') && (
            <button
              type="button"
              className={snap.status === 'finished' ? 'btn primary' : 'btn'}
              onClick={() => session.restart()}
            >
              {tr('Ricomincia')}
            </button>
          )}
          {!simple && (running || snap.status === 'paused') && (
            <button type="button" className="btn" onClick={() => session.finish()}>
              {tr('Termina')}
            </button>
          )}
          {!running && synth.available && (
            <button type="button" className="btn" onClick={listen} aria-pressed={previewing}>
              {previewing ? tr('Ferma') : tr('Guarda e ascolta')}
            </button>
          )}
          {simple && canScore && snap.view === 'score' && (
            <button type="button" className="btn" onClick={() => changeView('both')}>
              {tr('Aiuto: mostrami i tasti')}
            </button>
          )}
        </div>

        {!lockMode && !simple && (
          <div className="group extra">
            <span className="small muted">{tr('Modalità')}</span>
            <Seg<PracticeMode>
              label={tr('Modalità di pratica')}
              value={snap.mode}
              options={[
                { value: 'wait', label: MODE_LABELS.wait },
                { value: 'timed', label: MODE_LABELS.timed },
              ]}
              onChange={(mode) => session.setMode(mode)}
            />
          </div>
        )}

        <div className="group extra" hidden={simple}>
          <span className="small muted">{tr('Guida')}</span>
          {canScore ? (
            <Seg<GuideView>
              label={tr('Guida mostrata')}
              value={snap.view}
              options={[
                { value: 'keys', label: VIEW_LABELS.keys },
                { value: 'score', label: VIEW_LABELS.score },
                { value: 'both', label: VIEW_LABELS.both },
              ]}
              onChange={changeView}
            />
          ) : (
            <span className="small">
              {VIEW_LABELS.keys}
            </span>
          )}
        </div>

        {twoHands && (
          <div className="group">
            <span className="small muted">{tr('Mani')}</span>
            <Seg<HandSelection>
              label={tr('Mani da esercitare')}
              value={snap.hands}
              options={[
                { value: 'R', label: HANDS_LABELS.R },
                { value: 'L', label: HANDS_LABELS.L },
                { value: 'both', label: HANDS_LABELS.both },
              ]}
              onChange={(hands) => session.setHands(hands)}
            />
          </div>
        )}

        {hasAids && (
          <div className="group extra">
            <span className="small muted">{tr('Aiuti')}</span>
            <Seg
              label={tr('Quanti aiuti mostrare')}
              value={String(aid)}
              options={AIDS.filter((a) => a.level <= maxAid).map((a) => ({ value: String(a.level), label: a.label }))}
              onChange={(v) => changeAid(Number(v) as AidLevel)}
            />
          </div>
        )}

        <div className="group" role="group" aria-label={tr('Tempo')}>
          <button
            type="button"
            className="btn small"
            aria-label={tr('Più lento')}
            onClick={() => session.setBpm(clampBpm(snap.bpm - PRACTICE_CONFIG.bpmStep))}
          >
            −
          </button>
          <span className="tempo">
            {clickUnit(score.measures[0].timeSig) === 1.5 ? tr('{0} BPM (♩. = {1})', snap.bpm, Math.round(snap.bpm / 1.5)) : tr('{0} BPM', snap.bpm)}
          </span>
          <button
            type="button"
            className="btn small"
            aria-label={tr('Più veloce')}
            onClick={() => session.setBpm(clampBpm(snap.bpm + PRACTICE_CONFIG.bpmStep))}
          >
            +
          </button>
          {snap.mode === 'timed' && !anyPitch && !simple && (
            <label className="check">
              <input
                type="checkbox"
                checked={backing}
                disabled={micOnSpeakers}
                onChange={(e) => {
                  setBacking(e.target.checked);
                  savePrefs({ backing: e.target.checked });
                }}
              />
              {tr('Base musicale')}
              {micOnSpeakers ? tr(' (con il microfono serve la cuffia)') : ''}
            </label>
          )}
          {!simple && snap.bpm !== clampBpm(score.tempoBpm) && (
            <button type="button" className="btn small ghost" onClick={() => session.setBpm(score.tempoBpm)}>{tr('Tempo originale ({0})', score.tempoBpm)}</button>
          )}
        </div>
      </div>

      <p className="small muted" hidden={simple}>
        {snap.mode === 'wait'
          ? snap.status === 'ready'
            ? tr('Il cursore avanza solo quando suoni i tasti giusti: puoi anche iniziare suonando la prima nota. Il ritmo qui non viene valutato e le pause non richiedono nulla.')
            : tr('Il cursore avanza solo quando suoni i tasti giusti. Il ritmo qui non viene valutato e le pause non richiedono nulla.')
          : tr('Il cursore segue il metronomo e non si ferma per gli errori. Misuriamo note giuste, mancate, in più e attacchi in anticipo o in ritardo (tolleranza ±{0} ms).', PRACTICE_CONFIG.onTimeToleranceMs)}
        {anyPitch ? tr(' In questo esercizio va bene qualsiasi tasto: conta solo il momento in cui lo premi.') : ''}
        {mic.listening && snap.mode === 'timed' ? tr(' Con il microfono le note compaiono un attimo dopo: il giudizio sul tempo guarda a quando le hai suonate davvero.') : ''}
      </p>

      <div className="stage">
        {snap.status === 'countin' && (
          <div className="countin" aria-hidden="true">
            {snap.countIn}
          </div>
        )}

        {showScore && xml !== null && (
          <ScoreView xml={xml} beat={writtenBeat(score, cursorBeat)} showFingering={showFingering} zoom={compact ? zoom * 0.62 : zoom} legend={!simple} />
        )}

        {chords && snap.status !== 'finished' && (
          <p className="chord-now" aria-label={tr('Accordo della battuta')}>
            {[snap.measureIndex, snap.measureIndex + 1].map((i, k) => {
              const c = chords[i];
              return c ? (
                <span key={k} className={k ? 'next' : undefined}>
                  {k ? tr('poi {0}', chordName(c.root, c.minor, naming, score.key.fifths < 0)) : chordName(c.root, c.minor, naming, score.key.fifths < 0)}
                </span>
              ) : null;
            })}
          </p>
        )}
        <div className="todo">{todo}</div>
        <div className={`feedback ${feedbackClass}`} aria-live="polite">
          {feedbackText}
        </div>

        {leds.enabled && strip.status === 'error' && (
          <p className="small muted">{tr('La striscia LED non è collegata: puoi continuare con la guida sullo schermo.')}</p>
        )}

        {showKeys && (
          <VirtualKeyboard
            low={display.low}
            high={display.high}
            range={range}
            expected={visibleKeys}
            done={done}
            next={next}
            held={input.held}
            wrong={flash}
            labels={aid === 3 && !previewing ? 'off' : effectiveLabels}
            naming={naming}
            keyInfo={score.key}
            refTonic={refTonic}
            showFingering={showFingering && !poses}
            demoBase={hears ? null : demoBase}
            poses={poses}
            strip={(lights && strip.status !== 'connected') || (leds.enabled && leds.preview) ? { frame: lights ? ledFrame : strip.frame, settings: leds } : undefined}
            onDown={(m) => hub.demoNoteOn(m)}
            onUp={(m) => hub.demoNoteOff(m)}
            ariaLabel={tr('Tastiera virtuale: i tasti segnati sono quelli da suonare')}
          />
        )}
      </div>

      {hasAids && aid > 0 && <p className="small muted">{AIDS[aid].hint}</p>}

      {simple && (
        <p className="small muted">
          {anyPitch
            ? tr('Va bene qualsiasi tasto: conta solo premerlo a tempo con il clic.')
            : snap.mode === 'wait'
              ? tr('Suona il tasto segnato: il cursore ti aspetta.')
              : tr('Segui il clic del metronomo: il cursore non si ferma.')}
          {hears ? '' : tr(' Senza tastiera puoi toccare i tasti sullo schermo.')}
        </p>
      )}
      {!simple && showKeys && lit && (
        <ul className="legend" aria-label={tr('Legenda dei segni sui tasti')}>
          <li>
            <span className="lg rh">{handLetter('R')}</span> {tr('da suonare, mano destra')}
          </li>
          <li>
            <span className="lg lh">{handLetter('L')}</span> {tr('da suonare, mano sinistra')}
          </li>
          {snap.mode === 'wait' && (
            <li>
              <span className="lg done">✓</span> {tr('nota dell\'accordo già suonata')}
            </li>
          )}
          {snap.mode === 'timed' && (
            <li>
              <span className="lg next" /> {tr('nota successiva')}
            </li>
          )}
          <li>
            <span className="lg wrong">×</span> {tr('tasto diverso da quello atteso')}
          </li>
          <li>
            <span className="lg held" /> {tr('tasto che stai premendo')}
          </li>
          {outsideShown && (
            <li>
              <span className="lg out" /> {tr('fuori dall\'estensione del tuo strumento')}
            </li>
          )}
          {showFingering && hasFingering && (
            <li>
              <span className="lg finger">1</span> {tr('dito consigliato')} {poses ? tr('(numero sul dito)') : tr('(riga sopra i tasti)')}
            </li>
          )}
        </ul>
      )}
      {!simple && showKeys && effectiveLabels === 'degrees' && (
        <p className="small muted">{tr('Gradi della scala di {0}: {1}. ↑ / ↓ = ottava sopra / sotto; ♯ / ♭ = nota alterata rispetto alla scala. I gradi indicano la nota, non il dito.', keyName(score.key, naming), degreeLegend)}</p>
      )}
      {!simple && labels === 'degrees' && effectiveLabels !== 'degrees' && (
        <p className="small muted">
          {tr('La tonalità di questo brano non è indicata in modo affidabile: al posto dei gradi mostro i nomi delle note.')}
        </p>
      )}
      {!simple && showFingering && hasFingering && (
        <p className="small muted">{tr('Dita: 1 = pollice, 2 = indice, 3 = medio, 4 = anulare, 5 = mignolo. È un\'indicazione di studio: l\'app non può verificare quale dito usi.{0}', proposedFingering ? tr(' Dove il brano non le indica, le dita sono calcolate dall’app.') : '')}</p>
      )}
      {!simple && !hears && (
        <p className="small muted">{showKeys
          ? tr('Modalità demo: tocca i tasti qui sopra oppure usa i tasti del computer ({0} = tasti bianchi da un Do, {1} = tasti neri, {2} e {3} = ottava giù e su).', letters.white, letters.black, letters.down, letters.up)
          : tr('Modalità demo: usa i tasti del computer ({0} = tasti bianchi da un Do, {1} = tasti neri, {2} e {3} = ottava giù e su); per vedere dove cadono, passa alla guida «Entrambi».', letters.white, letters.black, letters.down, letters.up)}{' '}
          {tr('Gli accordi vanno premuti quasi insieme: con il mouse si preme un tasto alla volta, quindi per gli accordi servono i tasti del computer o più dita su uno schermo tattile. I tentativi fatti così sono segnati come demo.')}</p>
      )}

      <details hidden={simple}>
        <summary>{tr('Altre impostazioni')}</summary>
        <div className="stack">
          <div className="row">
            <label>
              {tr('Parti dalla battuta')}{' '}
              <select
                className="inline"
                value={snap.measureIndex}
                disabled={running}
                onChange={(e) => session.seekMeasure(Number(e.target.value))}
              >
                {measureOptions}
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={snap.loop !== null}
                disabled={running}
                onChange={(e) =>
                  session.setLoop(
                    e.target.checked
                      ? { start: snap.measureIndex, end: Math.min(measures.length - 1, snap.measureIndex + 1) }
                      : null,
                  )
                }
              />
              {tr('Ripeti un intervallo di battute (loop)')}
            </label>
            {snap.loop !== null && (
              <>
                <label>
                  {tr('dalla battuta')}{' '}
                  <select
                    className="inline"
                    value={snap.loop.start}
                    disabled={running}
                    onChange={(e) => {
                      const s = Number(e.target.value);
                      session.setLoop({ start: s, end: Math.max(s, snap.loop?.end ?? s) });
                    }}
                  >
                    {measureOptions}
                  </select>
                </label>
                <label>
                  {tr('alla battuta')}{' '}
                  <select
                    className="inline"
                    value={snap.loop.end}
                    disabled={running}
                    onChange={(e) => {
                      const en = Number(e.target.value);
                      session.setLoop({ start: Math.min(en, snap.loop?.start ?? en), end: en });
                    }}
                  >
                    {measureOptions}
                  </select>
                </label>
              </>
            )}
          </div>
          {running && <p className="small muted">{tr('Metti in pausa per cambiare battuta di partenza o loop.')}</p>}

          <div className="row">
            <label className="check">
              <input
                type="checkbox"
                checked={metronome}
                onChange={(e) => {
                  setMetronome(e.target.checked);
                  savePrefs({ metronome: e.target.checked });
                }}
              />
              {tr('Metronomo')} {snap.mode === 'wait' ? tr('(suona solo in «A tempo»)') : ''}
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={showFingering}
                onChange={(e) => {
                  setShowFingering(e.target.checked);
                  savePrefs({ showFingering: e.target.checked });
                }}
              />
              {tr('Mostra le dita consigliate')}
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={showHands}
                onChange={(e) => {
                  setShowHands(e.target.checked);
                  savePrefs({ showHands: e.target.checked });
                }}
              />
              {tr('Mostra le mani sulla tastiera')}
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={prefs.keySound}
                onChange={(e) => savePrefs({ keySound: e.target.checked }, true)}
              />
              {tr('Suono dell\'app anche per la tastiera MIDI (attivalo se usi un controller senza suoni propri)')}
            </label>
          </div>

          <div className="row">
            <span className="small muted">{tr('Etichette sui tasti')}</span>
            <Seg<KeyLabelMode>
              label={tr('Etichette sui tasti')}
              value={labels}
              options={[
                { value: 'names', label: KEY_LABEL_MODES.names },
                { value: 'degrees', label: KEY_LABEL_MODES.degrees },
                { value: 'off', label: KEY_LABEL_MODES.off },
              ]}
              onChange={(mode) => {
                setLabels(mode);
                savePrefs({ labels: mode });
              }}
            />
            <label className="check">
              <input type="checkbox" checked={wholeKeyboard} onChange={(e) => setWholeKeyboard(e.target.checked)} />
              {tr('Mostra tutta l\'estensione dello strumento')}
            </label>
          </div>

          {showScore && (
            <div className="row" role="group" aria-label={tr('Dimensione dello spartito')}>
              <span className="small muted">{tr('Dimensione dello spartito')}</span>
              <button
                type="button"
                className="btn small"
                aria-label={tr('Riduci lo spartito')}
                onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}
              >
                −
              </button>
              <span className="tempo">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                className="btn small"
                aria-label={tr('Ingrandisci lo spartito')}
                onClick={() => setZoom((z) => Math.min(1.8, Math.round((z + 0.1) * 10) / 10))}
              >
                +
              </button>
            </div>
          )}
        </div>
      </details>

      {emptyResult && (
        <div className="result">
          <p>{tr('Non hai suonato nessuna nota in questo tentativo: non c\'è nulla da salvare.')}</p>
          <button type="button" className="btn" onClick={() => session.restart()}>
            {tr('Ricomincia')}
          </button>
        </div>
      )}
      {result && !simple && (
        <ResultPanel
          result={result}
          rhythmOnly={anyPitch}
          touchAsked={session.asksTouch()}
          dynamicsAsked={session.asksDynamics()}
          suggestions={suggestions}
          onRetry={() => {
            session.restart();
            toTop();
          }}
          onPassage={practisePassage}
          onApply={(s) => applyAction(s.action)}
        />
      )}
      {result && take && !simple && (
        <div className="row take">
          <button type="button" className="btn small" onClick={replayTake} aria-pressed={takeState === 'playing'}>
            {takeState === 'playing' ? tr('Ferma') : tr('Riascoltati')}
          </button>
          {takeState === 'saved' ? (
            <span className="small">{tr('✓ Salvata tra le registrazioni')}</span>
          ) : (
            <button type="button" className="btn small ghost" onClick={saveTake}>
              {tr('Conserva la registrazione')}
            </button>
          )}
        </div>
      )}
      {footer}
    </section>
  );
}
