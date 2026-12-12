import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { Suggestion } from '../../adaptive/rules';
import { previewEvents } from '../../audio/synth';
import { PRACTICE_CONFIG } from '../../config';
import { clickUnit, isAccent } from '../../engine/metronome';
import { clampBpm, PracticeSession } from '../../engine/session';
import { systemClock } from '../../engine/types';
import type { AttemptResult, GuideView, PracticeMode, RetryPassage } from '../../engine/types';
import type { HandSelection, Score } from '../../music/model';
import { scoreToMusicXml } from '../../music/musicxml/serialize';
import { keyName, midiName, midiNameWithOctave, mod, referenceTonic } from '../../music/pitch';
import { hasBothHands, measureAt, midiRangeOf } from '../../music/timeline';
import type { MeasureLoop } from '../../music/timeline';
import { transposeLabel } from '../../music/transpose';
import type { KeyLabelMode, PracticePrefs } from '../../storage/types';
import { HANDS_LABELS, KEY_LABEL_MODES, MODE_LABELS, VIEW_LABELS } from '../labels';
import { useApp } from '../state';
import { ResultPanel } from './ResultPanel';
import { ScoreView } from './ScoreView';
import { useDemoKeys } from './useDemoKeys';
import { VirtualKeyboard } from './VirtualKeyboard';
import type { ExpectedKey } from './VirtualKeyboard';

export interface PlayerInitial {
  mode?: PracticeMode;
  view?: GuideView;
  hands?: HandSelection;
  bpm?: number;
  loop?: MeasureLoop | null;
  labels?: KeyLabelMode;
}

interface Props {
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
  footer?: ReactNode;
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
  footer,
}: Props) {
  const { hub, manager, synth, midi, profile, range, updateProfile } = useApp();
  const prefs = profile?.prefs ?? FALLBACK_PREFS;
  const naming = profile?.naming ?? 'it';
  const canScore = allowScore !== false && score.origin !== 'midi';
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
  const xml = useMemo(() => (canScore ? scoreToMusicXml(score) : null), [canScore, score]);
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);

  const [labels, setLabels] = useState<KeyLabelMode>(initial?.labels ?? prefs.labels);
  const [showFingering, setShowFingering] = useState(prefs.showFingering);
  const [metronome, setMetronome] = useState(prefs.metronome);
  const [wholeKeyboard, setWholeKeyboard] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [previewing, setPreviewing] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [emptyResult, setEmptyResult] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [flash, setFlash] = useState<number | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);

  const metronomeRef = useRef(metronome);
  metronomeRef.current = metronome;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const suggestionsForRef = useRef(suggestionsFor);
  suggestionsForRef.current = suggestionsFor;

  const running = snap.status === 'running' || snap.status === 'countin';
  const timedActive = snap.mode === 'timed' && running;
  const showKeys = snap.view !== 'score';
  const showScore = snap.view !== 'keys' && xml !== null;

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
  const expected = useMemo(() => {
    const map = new Map<number, ExpectedKey>();
    const step = snap.step;
    if (!step || step.isRest || snap.status === 'finished') return map;
    for (const m of step.midis) map.set(m, { hand: step.hands[m] ?? null, finger: step.fingerings[m] });
    return map;
  }, [snap.step, snap.status]);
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
  const done = snap.mode === 'wait' && !chordStale ? snap.registered : undefined;
  const next = useMemo(() => {
    if (snap.mode !== 'timed' || !snap.nextStep || snap.status === 'finished') return undefined;
    return snap.nextStep.midis.filter((m) => !expected.has(m));
  }, [snap.mode, snap.nextStep, snap.status, expected]);
  const cursorBeat = snap.step?.onset ?? snap.positionBeat;
  const hasFingering = useMemo(
    () => session.getSteps().some((s) => Object.keys(s.fingerings).length > 0),
    // gli step cambiano quando cambiano mani o intervallo
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session, snap.hands, snap.loop],
  );

  const effectiveLabels: KeyLabelMode = labels === 'degrees' && !score.key.reliable ? 'names' : labels;
  const refTonic = useMemo(() => referenceTonic(score.key, pieceRange.low), [score, pieceRange]);

  // ---- ingresso note e connessione -----------------------------------------
  useEffect(() => {
    const offNote = hub.onNote((e) => {
      if (e.type === 'noteOn') session.handleNoteOn(e.midi, e.timeMs, e.source);
    });
    const offConnection = manager.onConnectionChange((e) => {
      if (e === 'disconnected') session.handleDisconnect();
    });
    return () => {
      offNote();
      offConnection();
    };
  }, [hub, manager, session]);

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
    const frame = () => {
      session.tick();
      const s = session.getSnapshot();
      if (s.status !== 'running' && s.status !== 'countin') return;
      const r = session.rangeBeats();
      const span = r.end - r.start;
      const unit = clickUnit(measureAt(score, r.start).timeSig);
      const pos = session.livePositionBeat();
      const beatMs = 60000 / s.bpm;
      if (lastK !== null && pos < lastPos - 0.5) lastK -= Math.round(span / unit);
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
        if (metronomeRef.current && ctxNow !== null) {
          synth.click(ctxNow + Math.max(0, ((g - pos) * beatMs) / 1000), isAccent(score, musical));
        }
        lastK = k;
        k += 1;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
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

  // ---- fine del tentativo ---------------------------------------------------
  const finishedRef = useRef(false);
  useEffect(() => {
    if (snap.status === 'finished') {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const r = session.result();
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
  }, [snap.status, session]);

  // ---- azioni ---------------------------------------------------------------
  const changeView = (view: GuideView) => {
    if (view !== 'keys' && !canScore) return;
    session.setView(view);
    savePrefs({ view });
  };

  const toTop = () => rootRef.current?.scrollIntoView({ block: 'start' });

  const start = () => {
    synth.ensure();
    session.start();
  };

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
    setPreviewing(synth.playNotes(events, () => setPreviewing(false)));
  };

  const applyAction = (action: Suggestion['action']) => {
    if (action.mode && !lockMode) session.setMode(action.mode);
    if (action.hands && twoHands) session.setHands(action.hands);
    if (action.view) changeView(action.view);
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
  const lastNumber = measures[measures.length - 1]?.number ?? 1;
  let statusText: string;
  if (snap.status === 'ready') statusText = `Pronto · battuta ${snap.measureNumber} di ${lastNumber}`;
  else if (snap.status === 'countin') statusText = 'Conteggio iniziale…';
  else if (snap.status === 'paused') statusText = `In pausa alla battuta ${snap.measureNumber}`;
  else if (snap.status === 'finished') statusText = 'Tentativo concluso';
  else statusText = `Battuta ${snap.measureNumber} di ${lastNumber}`;
  if (snap.loop && snap.status !== 'finished') {
    const a = measures[snap.loop.start]?.number ?? snap.loop.start + 1;
    const b = measures[snap.loop.end]?.number ?? snap.loop.end + 1;
    statusText += ` · loop ${a}–${b}${snap.passes > 0 ? ` (ripetizione ${snap.passes + 1})` : ''}`;
  }

  let todo = '';
  if (snap.status !== 'finished' && snap.step) {
    if (snap.step.isRest) todo = 'Pausa: aspetta, non serve premere nulla';
    else if (anyPitch) todo = 'Premi un tasto qualsiasi sul battito';
    else if (!showKeys) todo = 'Leggi la nota sullo spartito e suonala';
    else if (effectiveLabels === 'off') todo = 'Da suonare: i tasti evidenziati';
    else todo = `Da suonare: ${snap.step.midis.map((m) => midiNameWithOctave(m, naming)).join(' · ')}`;
  }

  let feedbackText = '';
  let feedbackClass = '';
  const fb = snap.feedback;
  if (fb && snap.status !== 'ready' && snap.status !== 'finished') {
    const played = fb.midi !== undefined ? midiName(fb.midi, naming) : 'un altro tasto';
    if (snap.mode === 'wait') {
      if (fb.kind === 'wrong') {
        const wanted =
          snap.step && !snap.step.isRest ? snap.step.midis.map((m) => midiName(m, naming)).join(' + ') : '';
        feedbackText =
          showKeys && effectiveLabels !== 'off' && wanted
            ? `Hai suonato ${played}: qui serve ${wanted}. Nessun problema, riprova.`
            : `Hai suonato ${played}: non è la nota scritta. Riprova con calma.`;
        feedbackClass = 'bad';
      } else if (fb.kind === 'ok') {
        const step = snap.step;
        const missing =
          step && !step.isRest && snap.registered.length > 0
            ? step.midis.filter((m) => !snap.registered.includes(m))
            : [];
        if (missing.length === 0) {
          feedbackText = '✓ Giusto';
          feedbackClass = 'good';
        } else if (chordStale) {
          // Le note giuste ma separate non completano l'accordo: nessun errore, solo un'indicazione.
          feedbackText = 'Accordo: premi i tasti insieme, nello stesso momento.';
        } else if (showKeys && effectiveLabels !== 'off') {
          feedbackText = `Accordo: manca ancora ${missing.map((m) => midiName(m, naming)).join(' + ')}.`;
        } else {
          feedbackText = 'Accordo: manca ancora qualche nota.';
        }
      }
    } else if (fb.kind === 'ok') {
      feedbackText = '✓ A tempo';
      feedbackClass = 'good';
    } else if (fb.kind === 'early') {
      feedbackText = 'In anticipo: aspetta il clic';
      feedbackClass = 'bad';
    } else if (fb.kind === 'late') {
      feedbackText = 'In ritardo: anticipa un poco';
      feedbackClass = 'bad';
    } else if (fb.kind === 'miss') {
      feedbackText = 'Nota mancata: il cursore prosegue, riprendi dalla prossima';
      feedbackClass = 'bad';
    } else {
      feedbackText = anyPitch ? 'Tocco in più' : `Nota in più o diversa (${played})`;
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
      {m.number}
    </option>
  ));

  return (
    <section
      ref={rootRef}
      className={`player${snap.view === 'score' ? ' score-only' : ''}`}
      aria-label={`Pratica: ${title}`}
    >
      <div className="player-bar">
        <span className="player-status" role="status">
          {statusText}
        </span>
        {!midi.connected && <span className="chip warn">Modalità demo</span>}
        {score.transposedBy !== 0 && <span className="chip">Versione trasposta: {transposeLabel(score.transposedBy)}</span>}
      </div>

      {snap.pauseReason === 'disconnected' && (
        <div className="banner warn" role="alert">
          <p>
            <strong>Tastiera scollegata: pratica in pausa.</strong> La posizione è conservata (battuta{' '}
            {snap.measureNumber}). Ricollega la tastiera e premi «Riprendi», oppure continua con la tastiera virtuale.
          </p>
        </div>
      )}

      <div className="player-controls">
        <div className="group">
          {snap.status === 'ready' && (
            <button type="button" className="btn primary" onClick={start}>
              Avvia
            </button>
          )}
          {running && (
            <button type="button" className="btn primary" onClick={() => session.pause('user')}>
              Pausa
            </button>
          )}
          {snap.status === 'paused' && (
            <button type="button" className="btn primary" onClick={start}>
              Riprendi
            </button>
          )}
          {(snap.status === 'paused' || snap.status === 'finished') && (
            <button
              type="button"
              className={snap.status === 'finished' ? 'btn primary' : 'btn'}
              onClick={() => session.restart()}
            >
              Ricomincia
            </button>
          )}
          {(running || snap.status === 'paused') && (
            <button type="button" className="btn" onClick={() => session.finish()}>
              Termina
            </button>
          )}
          {!running && synth.available && (
            <button type="button" className="btn" onClick={listen} aria-pressed={previewing}>
              {previewing ? 'Ferma ascolto' : 'Ascolta'}
            </button>
          )}
        </div>

        {!lockMode && (
          <div className="group">
            <span className="small muted">Modalità</span>
            <Seg<PracticeMode>
              label="Modalità di pratica"
              value={snap.mode}
              options={[
                { value: 'wait', label: MODE_LABELS.wait },
                { value: 'timed', label: MODE_LABELS.timed },
              ]}
              onChange={(mode) => session.setMode(mode)}
            />
          </div>
        )}

        <div className="group">
          <span className="small muted">Guida</span>
          {canScore ? (
            <Seg<GuideView>
              label="Guida mostrata"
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
              {score.origin === 'midi' ? ' (per i file MIDI è disponibile solo la guida sui tasti)' : ''}
            </span>
          )}
        </div>

        {twoHands && (
          <div className="group">
            <span className="small muted">Mani</span>
            <Seg<HandSelection>
              label="Mani da esercitare"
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

        <div className="group" role="group" aria-label="Tempo">
          <button
            type="button"
            className="btn small"
            aria-label="Più lento"
            onClick={() => session.setBpm(clampBpm(snap.bpm - PRACTICE_CONFIG.bpmStep))}
          >
            −
          </button>
          <span className="tempo">{snap.bpm} BPM</span>
          <button
            type="button"
            className="btn small"
            aria-label="Più veloce"
            onClick={() => session.setBpm(clampBpm(snap.bpm + PRACTICE_CONFIG.bpmStep))}
          >
            +
          </button>
          {snap.bpm !== clampBpm(score.tempoBpm) && (
            <button type="button" className="btn small ghost" onClick={() => session.setBpm(score.tempoBpm)}>
              Tempo originale ({score.tempoBpm})
            </button>
          )}
        </div>
      </div>

      <p className="small muted">
        {snap.mode === 'wait'
          ? snap.status === 'ready'
            ? 'Il cursore avanza solo quando suoni i tasti giusti: puoi anche iniziare suonando la prima nota. Il ritmo qui non viene valutato e le pause non richiedono nulla.'
            : 'Il cursore avanza solo quando suoni i tasti giusti. Il ritmo qui non viene valutato e le pause non richiedono nulla.'
          : `Il cursore segue il metronomo e non si ferma per gli errori. Misuriamo note giuste, mancate, in più e attacchi in anticipo o in ritardo (tolleranza ±${PRACTICE_CONFIG.onTimeToleranceMs} ms).`}
        {anyPitch ? ' In questo esercizio va bene qualsiasi tasto: conta solo il momento in cui lo premi.' : ''}
      </p>

      <div className="stage">
        {snap.status === 'countin' && (
          <div className="countin" aria-hidden="true">
            {snap.countIn}
          </div>
        )}

        {showScore && xml !== null && (
          <ScoreView xml={xml} beat={cursorBeat} showFingering={showFingering} zoom={zoom} />
        )}

        <div className="todo">{todo}</div>
        <div className={`feedback ${feedbackClass}`} aria-live="polite">
          {feedbackText}
        </div>

        {showKeys && (
          <VirtualKeyboard
            low={display.low}
            high={display.high}
            range={range}
            expected={expected}
            done={done}
            next={next}
            held={input.held}
            wrong={flash}
            labels={effectiveLabels}
            naming={naming}
            keyInfo={score.key}
            refTonic={refTonic}
            showFingering={showFingering}
            demoBase={midi.connected ? null : demoBase}
            onDown={(m) => hub.demoNoteOn(m)}
            onUp={(m) => hub.demoNoteOff(m)}
            ariaLabel="Tastiera virtuale: i tasti segnati sono quelli da suonare"
          />
        )}
      </div>

      {showKeys && (
        <ul className="legend" aria-label="Legenda dei segni sui tasti">
          <li>
            <span className="lg rh">D</span> da suonare, mano destra
          </li>
          <li>
            <span className="lg lh">S</span> da suonare, mano sinistra
          </li>
          {snap.mode === 'wait' && (
            <li>
              <span className="lg done">✓</span> nota dell'accordo già suonata
            </li>
          )}
          {snap.mode === 'timed' && (
            <li>
              <span className="lg next" /> nota successiva
            </li>
          )}
          <li>
            <span className="lg wrong">×</span> tasto diverso da quello atteso
          </li>
          <li>
            <span className="lg held" /> tasto che stai premendo
          </li>
          {outsideShown && (
            <li>
              <span className="lg out" /> fuori dall'estensione del tuo strumento
            </li>
          )}
          {showFingering && hasFingering && (
            <li>
              <span className="lg finger">1</span> dito consigliato (riga sopra i tasti)
            </li>
          )}
        </ul>
      )}
      {showKeys && effectiveLabels === 'degrees' && (
        <p className="small muted">
          Gradi della scala di {keyName(score.key, naming)}: {degreeLegend}. ↑ / ↓ = ottava sopra / sotto; ♯ / ♭ = nota
          alterata rispetto alla scala. I gradi indicano la nota, non il dito.
        </p>
      )}
      {labels === 'degrees' && effectiveLabels !== 'degrees' && (
        <p className="small muted">
          La tonalità di questo brano non è indicata in modo affidabile: al posto dei gradi mostro i nomi delle note.
        </p>
      )}
      {showFingering && hasFingering && (
        <p className="small muted">
          Dita: 1 = pollice, 2 = indice, 3 = medio, 4 = anulare, 5 = mignolo. È un'indicazione di studio: l'app non può
          verificare quale dito usi.
        </p>
      )}
      {!midi.connected && (
        <p className="small muted">
          Modalità demo: {showKeys ? 'tocca i tasti qui sopra oppure usa' : 'usa'} i tasti del computer (A S D F G H J K
          = tasti bianchi da un Do, W E T Y U = tasti neri, Z e X = ottava giù e su)
          {showKeys ? '' : '; per vedere dove cadono, passa alla guida «Entrambi»'}. Gli accordi vanno premuti quasi
          insieme: con il mouse si preme un tasto alla volta, quindi per gli accordi servono i tasti del computer o più
          dita su uno schermo tattile. I tentativi fatti così sono segnati come demo.
        </p>
      )}

      <details>
        <summary>Altre impostazioni</summary>
        <div className="stack">
          <div className="row">
            <label>
              Parti dalla battuta{' '}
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
              Ripeti un intervallo di battute (loop)
            </label>
            {snap.loop !== null && (
              <>
                <label>
                  dalla{' '}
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
                  alla{' '}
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
          {running && <p className="small muted">Metti in pausa per cambiare battuta di partenza o loop.</p>}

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
              Metronomo {snap.mode === 'wait' ? '(suona solo in «A tempo»)' : ''}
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
              Mostra le dita consigliate
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={prefs.keySound}
                onChange={(e) => savePrefs({ keySound: e.target.checked }, true)}
              />
              Suono dell'app anche per la tastiera MIDI (attivalo se usi un controller senza suoni propri)
            </label>
          </div>

          <div className="row">
            <span className="small muted">Etichette sui tasti</span>
            <Seg<KeyLabelMode>
              label="Etichette sui tasti"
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
              Mostra tutta l'estensione dello strumento
            </label>
          </div>

          {showScore && (
            <div className="row" role="group" aria-label="Dimensione dello spartito">
              <span className="small muted">Dimensione dello spartito</span>
              <button
                type="button"
                className="btn small"
                aria-label="Riduci lo spartito"
                onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}
              >
                −
              </button>
              <span className="tempo">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                className="btn small"
                aria-label="Ingrandisci lo spartito"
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
          <p>Non hai suonato nessuna nota in questo tentativo: non c'è nulla da salvare.</p>
          <button type="button" className="btn" onClick={() => session.restart()}>
            Ricomincia
          </button>
        </div>
      )}
      {result && (
        <ResultPanel
          result={result}
          rhythmOnly={anyPitch}
          suggestions={suggestions}
          onRetry={() => {
            session.restart();
            toTop();
          }}
          onPassage={practisePassage}
          onApply={(s) => applyAction(s.action)}
        />
      )}
      {footer}
    </section>
  );
}
