import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { MIC_CONFIG } from '../../config';
import { approachFrame, buildFrame, type LedPixel } from '../../leds/frame';
import type { Hand } from '../../music/model';
import { midiName } from '../../music/pitch';
import { BEAT_COUNT_IN, BEAT_LAPS, BeatDrill, FADE_STEPS, fitLights, LightDrill, type BeatView, type LightExercise, type LightKey, type LightOutcome, type LightRound } from '../../training/lights';
import { newSeed } from '../../training/random';
import { shiftText } from '../components/FitPlayer';
import { GrandNote } from '../components/GrandNote';
import { useDemoKeys } from '../components/useDemoKeys';
import { VirtualKeyboard } from '../components/VirtualKeyboard';
import { useApp } from '../state';
import { oneOf, useMicHints } from '../useMicHints';
import { useScreenAwake } from '../wakeLock';
import { localeInfo, localeTag, tr } from '../../i18n';

const TICK_MS = 40;
/** Con il mouse un accordo si preme un tasto alla volta. */
export const DEMO_CHORD_MS = 6000;
export const asMap = (keys: LightKey[]) => new Map<number, { hand: Hand }>(keys.map((k) => [k.midi, { hand: k.hand }]));

/** Manda le luci alla striscia e dice se copiarle sullo schermo (sempre, se quella vera non c'è). */
export function useStrip(frame: LedPixel[]) {
  const { leds, ledClient } = useApp();
  const state = useSyncExternalStore(ledClient.subscribe, ledClient.getState);
  useEffect(() => {
    if (leds.enabled) ledClient.show(frame);
  }, [frame, leds.enabled, ledClient]);
  useEffect(() => () => ledClient.clear(), [ledClient]);
  return state.status !== 'connected' || leds.preview ? { frame, settings: leds } : undefined;
}

export function Keys({ keys, strip, wrong, labels, flats }: { keys: number[]; strip: ReturnType<typeof useStrip>; wrong: number | null; labels: 'names' | 'off'; flats?: boolean }) {
  const { hub, range, profile, hears } = useApp();
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);
  const low = Math.floor(Math.min(...keys) / 12) * 12;
  const high = low + Math.max(24, Math.ceil((Math.max(...keys) - low) / 12) * 12);
  const demoBase = useDemoKeys(hub, low, low, high);
  return (
    <VirtualKeyboard
      low={low}
      high={high}
      range={range}
      held={input.held}
      wrong={wrong}
      labels={labels}
      flats={flats}
      naming={profile?.naming ?? localeInfo().naming}
      demoBase={hears ? null : demoBase}
      strip={strip}
      onDown={(m) => hub.demoNoteOn(m)}
      onUp={(m) => hub.demoNoteOff(m)}
      ariaLabel={tr('Tastiera virtuale: la luce sopra i tasti indica quello da suonare')}
    />
  );
}

function ShiftNote({ shift, folded }: { shift: number; folded: boolean }) {
  if (shift === 0 && !folded) return null;
  return <p className="fit-note">{folded ? tr('La tua tastiera è piccola: suona ogni nota nell’ottava che hai. La luce ti dice dove.') : tr('La tua tastiera è piccola: suona le stesse note {0}.', shiftText(shift))}</p>;
}

const roundKeys = (rounds: LightRound[]) => rounds.flatMap((r) => r.keys.map((k) => k.midi));

export function DrillPlay({ exercise, onDone }: { exercise: LightExercise & { kind: 'drill' }; onDone: (o: LightOutcome) => void }) {
  const { hub, synth, range, leds, profile, hears, mic } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const now = () => performance.now();
  const [{ drill, fit }] = useState(() => {
    const fit = fitLights(exercise.rounds(newSeed(), range), range);
    const drill = new LightDrill(fit.rounds, exercise.mode, now(), {
      anyOctave: exercise.cue === 'name',
      chordMs: hears ? undefined : DEMO_CHORD_MS,
      lagMs: mic.listening ? MIC_CONFIG.inputLagMs : 0,
    });
    return { drill, fit };
  });
  const [view, setView] = useState(() => drill.view(now()));
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const refresh = useCallback(() => {
    drill.tick(now());
    const v = drill.view(now());
    setView((old) => (JSON.stringify(old) === JSON.stringify(v) ? old : v));
  }, [drill]);

  useEffect(() => hub.onNote((e) => {
    if (e.type !== 'noteOn') return;
    drill.noteOn(e.midi, now());
    refresh();
  }), [hub, drill, refresh]);
  useEffect(() => {
    const id = window.setInterval(refresh, TICK_MS);
    return () => window.clearInterval(id);
  }, [refresh]);
  useEffect(() => {
    if (view.phase === 'done') doneRef.current(view.outcome);
  }, [view.phase, view.outcome]);

  // Durante la dimostrazione si sente anche la frase, se l'esercizio non è «senza suono».
  const round = drill.current;
  const showing = view.phase === 'show';
  useEffect(() => {
    if (!showing || !round || exercise.silent) return;
    synth.playNotes(round.keys.map((k, i) => ({ midi: k.midi, startSec: round.together ? 0 : i * 0.8, durSec: round.together ? 1.6 : 0.6 })));
    return () => synth.stopPreview();
  }, [showing, round, exercise.silent, synth]);

  const frame = useMemo(
    () => buildFrame({ expected: asMap(view.lit), next: asMap(view.next), wrong: view.phase === 'ask' ? view.wrong : null }, range, { ...leds, showNext: true }),
    [view, range, leds],
  );
  const strip = useStrip(frame);
  const waiting = view.phase === 'ask' && round ? round.keys.filter((_, i) => (round.together ? true : i === view.played.length)).map((k) => k.midi) : [];
  useMicHints(waiting.length === 0 ? null : round?.together ? { midis: waiting, chords: [waiting] } : oneOf(waiting));

  const target = round?.keys[0];
  const all = useMemo(() => roundKeys(drill.rounds), [drill]);
  const ask = !round
    ? ''
    : showing
      ? round.together ? tr('Guarda la forma') : tr('Guarda la frase')
      : exercise.cue === 'name'
        ? midiName(target!.midi, naming)
        : exercise.cue === 'staff'
          ? tr('Che nota è? Suonala')
          : exercise.mode === 'recall'
            ? tr('Adesso tu')
            : round.together ? tr('Premi insieme i tasti accesi') : tr('Premi il tasto sotto la luce');
  const feedback =
    view.phase === 'ok'
      ? view.helped ? tr('Giusto, con l’aiuto della luce') : tr('✓ Giusto')
      : view.wrong !== null
        ? tr('{0}: non è questo', midiName(view.wrong, naming))
        : view.phase === 'ask' && round && round.keys.length > 1 && view.played.length
          ? tr('{0} di {1}', view.played.length, round.keys.length)
          : '';

  return (
    <div className="player light-play">
      <ShiftNote {...fit} />
      <p className="player-status">
        {tr('{0} di {1}', Math.min(view.round + 1, view.rounds), view.rounds)}
        {round?.title ? `, ${round.title}` : ''}
      </p>
      {exercise.cue === 'staff' && target && <GrandNote midi={target.written ?? target.midi} bass={target.hand === 'L'} />}
      <p className="todo" aria-live="polite">{ask}</p>
      <div className={`feedback${view.phase === 'ok' ? ' good' : view.wrong !== null ? ' bad' : ''}`} role="status">
        {feedback}
      </div>
      <Keys keys={all} strip={strip} wrong={view.phase === 'ask' ? view.wrong : null} labels={exercise.mode === 'fade' ? 'off' : 'names'} />
      <div className="row light-foot">
        {exercise.mode === 'fade' && (
          <span className="small muted">{tr('La luce aspetta {0} secondi', (FADE_STEPS[view.wait] / 1000).toLocaleString(localeTag()))}</span>
        )}
        {exercise.mode === 'recall' && (
          <button
            type="button"
            className="btn small"
            disabled={view.phase !== 'ask'}
            onClick={() => {
              drill.again(now());
              refresh();
            }}
          >
            {tr('Fammelo rivedere')}
          </button>
        )}
      </div>
    </div>
  );
}

const LAPS = [tr('Le luci ti vengono incontro'), tr('La luce si accende solo sul battito'), tr('Al buio: il tempo lo tieni tu')];

export function BeatPlay({ exercise, onDone }: { exercise: LightExercise & { kind: 'beat' }; onDone: (o: LightOutcome, lean: number | null) => void }) {
  const { hub, synth, range, leds, latency, latencyPath } = useApp();
  const delay = latency[latencyPath] ?? 0;
  const [fit] = useState(() => fitLights([{ keys: exercise.keys }], range));
  const [drill] = useState(() => new BeatDrill(fit.rounds[0].keys, exercise.bpm, performance.now() + 300, delay));
  const [view, setView] = useState<BeatView>(() => drill.view(performance.now()));
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useScreenAwake('lights', true);

  useEffect(() => hub.onNote((e) => e.type === 'noteOn' && drill.noteOn(e.midi, e.timeMs)), [hub, drill]);
  useEffect(() => {
    synth.ensure();
    let raf = 0;
    let clicked = -BEAT_COUNT_IN - 1;
    const loop = () => {
      const t = performance.now();
      const v = drill.view(t);
      setView(v);
      const audio = synth.currentTime();
      while (audio !== null && clicked + 1 < drill.total && drill.timeOf(clicked + 1) - t < 120) {
        clicked++;
        const late = t - drill.timeOf(clicked);
        if (late < 60) synth.click(audio + Math.max(0, -late / 1000), clicked % 4 === 0);
      }
      if (v.done) doneRef.current(drill.outcome(), drill.lean());
      else raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    // Con la scheda nascosta i fotogrammi si fermano: l'esercizio a tempo non avrebbe più senso.
    return () => cancelAnimationFrame(raf);
  }, [drill, synth]);

  const pixels = approachFrame(view.target, view.distance, view.on, range, leds);
  const key = JSON.stringify(pixels);
  // Il quadro cambia solo quando cambia una luce, non a ogni fotogramma.
  const frame = useMemo(() => JSON.parse(key) as LedPixel[], [key]);
  const strip = useStrip(frame);
  const coming = drill.keyOf(Math.max(0, Math.round(view.beat)));
  useMicHints(coming ? oneOf([coming.midi]) : null);

  const last = Math.min(drill.total - 1, Math.floor(view.beat));
  const hit = [last, last - 1].map((i) => drill.hits[i]).find((h) => h?.off != null);
  const counting = view.beat < 0;
  return (
    <div className="player light-play">
      <ShiftNote {...fit} />
      <p className="player-status">{counting ? tr('Ascolta i quattro battiti') : tr('Giro {0} di {1}', view.lap + 1, BEAT_LAPS)}</p>
      <p className="todo" aria-live="polite">{counting ? Math.max(1, BEAT_COUNT_IN + 1 + Math.floor(view.beat)) : LAPS[view.lap]}</p>
      <div className="feedback" role="status">{hit?.off == null ? '' : Math.abs(hit.off) <= 70 ? tr('A tempo') : hit.off < 0 ? tr('Un po’ in anticipo') : tr('Un po’ in ritardo')}</div>
      <Keys keys={drill.keys.map((k) => k.midi)} strip={strip} wrong={null} labels="names" />
      <div className="beats" role="img" aria-label={tr('{0} note a tempo', view.hits.filter((h) => h.off !== null && Math.abs(h.off) <= 150).length)}>
        {view.hits.map((h, i) => (
          <i key={i} className={h.off !== null && Math.abs(h.off) <= 150 ? 'on' : undefined} style={{ flexGrow: 1 }} />
        ))}
      </div>
    </div>
  );
}
