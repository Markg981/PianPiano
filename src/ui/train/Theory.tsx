import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildFrame } from '../../leds/frame';
import { isBlackKey, keyName, midiName } from '../../music/pitch';
import { fitMidis, LightDrill, lightStars, type LightStars } from '../../training/lights';
import { newSeed } from '../../training/random';
import { CIRCLE, nextTheory, scaleNames, scaleOf, signatureText, THEORY, theoryPassed, type Key, type TheoryChapter, type TheoryExample, type TheoryQuestion } from '../../training/theory';
import { KeySignature } from '../components/KeySignature';
import { useApp } from '../state';
import { oneOf, useMicHints } from '../useMicHints';
import { asMap, DEMO_CHORD_MS, Keys, useStrip } from './LightPlay';
import { localeInfo, tr } from '../../i18n';

const starText = (n: number) => `${'★'.repeat(n)}${'☆'.repeat(3 - n)}`;
const BEAT = 0.5;
const right = (midis: number[]) => midis.map((midi) => ({ midi, hand: 'R' as const }));
const EMPTY: number[] = [];

/** Suona un esempio e accende i tasti mentre suonano; la forma intera resta tenue. */
function useExample() {
  const { synth, range } = useApp();
  const [shown, setShown] = useState<{ example: TheoryExample; at: number | null } | null>(null);
  const timers = useRef<number[]>([]);
  const stop = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  }, []);
  useEffect(() => () => {
    stop();
    synth.stopPreview();
  }, [stop, synth]);
  const play = (given: TheoryExample) => {
    stop();
    synth.ensure();
    // Sulle tastiere piccole l'esempio si sposta d'ottava, così le luci cadono su tasti che esistono.
    const example = { ...given, midis: fitMidis(given.midis, range) };
    let beat = 0;
    const events = example.midis.map((midi, i) => {
      const length = example.beats?.[i] ?? 1;
      const e = { midi, startSec: example.together ? 0 : beat * BEAT, durSec: example.together ? 1.6 : length * BEAT * 0.92, velocity: example.velocities?.[i] };
      beat += length;
      return e;
    });
    synth.playNotes(events);
    setShown({ example, at: example.together ? null : 0 });
    if (!example.together) events.forEach((e, i) => i > 0 && timers.current.push(window.setTimeout(() => setShown({ example, at: i }), 80 + e.startSec * 1000)));
    timers.current.push(window.setTimeout(() => setShown({ example, at: example.together ? null : example.midis.length }), 80 + (example.together ? 1.6 : beat * BEAT) * 1000));
  };
  return { shown, play };
}

function ShownKeys({ shown, fallback, flats }: { shown: { example: TheoryExample; at: number | null } | null; fallback: number[]; flats?: boolean }) {
  const { range, leds } = useApp();
  const frame = useMemo(() => {
    const midis = shown?.example.midis ?? EMPTY;
    const now = shown?.at == null ? midis : midis.slice(shown.at, shown.at + 1);
    return buildFrame({ expected: asMap(right(now)), next: asMap(right(midis)) }, range, { ...leds, showNext: true });
  }, [shown, range, leds]);
  const strip = useStrip(frame);
  return <Keys keys={shown?.example.midis ?? fallback} strip={strip} wrong={null} labels="names" flats={flats} />;
}

function Examples({ chapter, naming }: { chapter: TheoryChapter; naming: 'it' | 'en' }) {
  const { shown, play } = useExample();
  const list = useMemo(() => chapter.examples(naming), [chapter, naming]);
  return (
    <div>
      <div className="row">
        {list.map((e) => (
          <button key={e.label} type="button" className="btn" aria-pressed={shown?.example.label === e.label} onClick={() => play(e)}>
            {e.label}
          </button>
        ))}
      </div>
      <p className="small muted">{tr('Tocca un esempio: lo senti e lo vedi acceso sui tasti.')}</p>
      <ShownKeys shown={shown} fallback={list[0].midis} flats={chapter.id === 'maggiore' && (shown?.example.midis ?? []).some((m) => m % 12 === 10)} />
    </div>
  );
}

/** Il circolo: fuori le tonalità maggiori, dentro le relative minori. */
function Circle({ naming }: { naming: 'it' | 'en' }) {
  const { shown, play } = useExample();
  const [key, setKey] = useState<Key>({ fifths: 0, mode: 'major' });
  const choose = (k: Key) => {
    setKey(k);
    play({ label: keyName(k, naming), midis: scaleOf(k) });
  };
  const place = (i: number, radius: number) => {
    const a = (i / 12) * 2 * Math.PI;
    return { left: `${50 + radius * Math.sin(a)}%`, top: `${50 - radius * Math.cos(a)}%` };
  };
  /** Solo la tonica: «maggiore» e «minore» li dice il cerchio (e il nome completo, a chi usa un lettore di schermo). */
  const tonic = (k: Key) => scaleNames(k, naming)[0];
  const spoken = (k: Key) => `${keyName(k, naming)}, ${signatureText(k.fifths)}`;
  const names = scaleNames(key, naming);
  return (
    <div className="stack">
      <div className="circle-view">
        <div className="circle" role="group" aria-label={tr('Circolo delle quinte')}>
          {CIRCLE.map((fifths, i) => {
            const k: Key = { fifths, mode: 'major' };
            return (
              <button key={fifths} type="button" style={place(i, 39)} aria-label={spoken(k)} aria-pressed={key.fifths === fifths && key.mode === 'major'} onClick={() => choose(k)}>
                {tonic(k)}
              </button>
            );
          })}
          {CIRCLE.map((fifths, i) => {
            const k: Key = { fifths, mode: 'minor' };
            return (
              <button key={`m${fifths}`} type="button" className="minor" style={place(i, 23.5)} aria-label={spoken(k)} aria-pressed={key.fifths === fifths && key.mode === 'minor'} onClick={() => choose(k)}>
                {tonic(k)}
              </button>
            );
          })}
        </div>
        <div>
          <h3>{keyName(key, naming)}</h3>
          <KeySignature fifths={key.fifths} />
          <p>{signatureText(key.fifths)}</p>
          <p className="scale-names">{[...names, names[0]].join(' ')}</p>
          <p className="small muted">{tr('Fuori le tonalità maggiori, dentro le relative minori. Tocca una tonalità per ascoltare la sua scala.')}</p>
        </div>
      </div>
      <ShownKeys shown={shown} fallback={[57, 72]} flats={key.fifths < 0} />
    </div>
  );
}

function PlayQuestion({ q: given, onAnswer }: { q: TheoryQuestion & { kind: 'play' }; onAnswer: (alone: boolean) => void }) {
  const { hub, range, leds, profile, hears } = useApp();
  const q = useMemo(() => {
    const all = fitMidis([...given.midis, ...(given.from === undefined ? [] : [given.from])], range);
    return { ...given, midis: all.slice(0, given.midis.length), from: given.from === undefined ? undefined : all[all.length - 1] };
  }, [given, range]);
  const naming = profile?.naming ?? localeInfo().naming;
  const [drill] = useState(() => new LightDrill([{ keys: right(q.midis), together: q.together }], 'ask', performance.now(), { anyOctave: true, chordMs: hears ? undefined : DEMO_CHORD_MS }));
  const [view, setView] = useState(() => drill.view(performance.now()));
  const answered = useRef(false);
  const answer = useRef(onAnswer);
  answer.current = onAnswer;
  const refresh = useCallback(() => {
    const t = performance.now();
    drill.tick(t);
    const v = drill.view(t);
    setView((old) => (v.phase === 'done' || JSON.stringify(old) === JSON.stringify(v) ? old : v));
    if (v.phase === 'ok' && !answered.current) {
      answered.current = true;
      answer.current(v.outcome.alone === 1);
    }
  }, [drill]);
  useEffect(() => hub.onNote((e) => {
    if (e.type !== 'noteOn') return;
    drill.noteOn(e.midi, performance.now());
    refresh();
  }), [hub, drill, refresh]);
  useEffect(() => {
    const id = window.setInterval(refresh, 60);
    return () => window.clearInterval(id);
  }, [refresh]);
  const ok = view.phase === 'ok';
  const frame = useMemo(
    () => buildFrame({ expected: asMap(ok ? right(q.midis) : view.lit), next: q.from !== undefined && !ok ? new Map([[q.from, { hand: null }]]) : undefined, wrong: ok ? null : view.wrong }, range, { ...leds, showNext: true }),
    [ok, q, view, range, leds],
  );
  const strip = useStrip(frame);
  const wanted = ok ? [] : q.together ? q.midis : [q.midis[view.played.length]];
  useMicHints(wanted.length === 0 ? null : q.together ? { midis: wanted, chords: [wanted] } : oneOf(wanted));
  return (
    <>
      <div className={`feedback${view.wrong !== null && !ok ? ' bad' : ''}`} role="status">
        {ok ? '' : view.wrong !== null ? tr('{0}: non è questo', midiName(view.wrong, naming)) : q.midis.length > 1 && view.played.length ? tr('{0} di {1}', view.played.length, q.midis.length) : q.from !== undefined && !view.helped ? tr('La luce tenue segna la nota di partenza.') : ''}
      </div>
      <Keys keys={[...q.midis, ...(q.from === undefined ? [] : [q.from]), 60]} strip={strip} wrong={ok ? null : view.wrong} labels={q.midis.every((m) => !isBlackKey(m)) ? 'names' : 'off'} />
    </>
  );
}

function Listen({ example }: { example: TheoryExample }) {
  const { play } = useExample();
  return (
    <button type="button" className="btn" onClick={() => play(example)}>
      {tr('Ascolta')}
    </button>
  );
}

function Quiz({ chapter, onDone }: { chapter: TheoryChapter; onDone: (right: number, asked: number) => void }) {
  const { profile } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const [list] = useState(() => chapter.questions(newSeed(), naming));
  const [at, setAt] = useState(0);
  const [won, setWon] = useState(0);
  const [answer, setAnswer] = useState<{ ok: boolean; picked?: number } | null>(null);
  const q = list[at];
  const settle = (ok: boolean, picked?: number) => {
    setAnswer({ ok, picked });
    if (ok) setWon((n) => n + 1);
  };
  const next = () => {
    if (at + 1 >= list.length) return onDone(won, list.length);
    setAnswer(null);
    setAt(at + 1);
  };
  return (
    <div className="player light-play">
      <p className="player-status">{tr('Domanda {0} di {1}', at + 1, list.length)}</p>
      <p className="todo" aria-live="polite">{q.prompt}</p>
      {q.kind === 'play' ? (
        <PlayQuestion key={at} q={q} onAnswer={(alone) => settle(alone)} />
      ) : (
        <div className="row">
          {q.listen && <Listen key={at} example={q.listen} />}
          {q.options.map((o, i) => (
            <button key={o} type="button" className={`btn answer${answer && i === q.correct ? ' primary' : ''}`} disabled={answer !== null} onClick={() => settle(i === q.correct, i)}>
              {o}
            </button>
          ))}
        </div>
      )}
      <div className="light-foot" role="status">
        {answer && (
          <p>
            <span className={`theory-answer feedback ${answer.ok ? 'good' : ''}`}>{answer.ok ? tr('✓ Giusto') : q.kind === 'play' ? tr('Trovato, con qualche tentativo.') : tr('La risposta è: {0}.', q.options[q.correct])}</span> {q.why}
          </p>
        )}
      </div>
      {answer && (
        <button type="button" className="btn primary" onClick={next}>
          {at + 1 >= list.length ? tr('Vedi il risultato') : tr('Avanti')}
        </button>
      )}
    </div>
  );
}

const bring = (el: HTMLElement | null) => {
  if (window.matchMedia('(max-width: 820px)').matches) el?.scrollIntoView({ block: 'start' });
};

/** Teoria da suonare: dieci capitoli, ciascuno con esempi accesi sui tasti e una prova. */
export function Theory() {
  const { profile, updateTraining } = useApp();
  const progress = profile?.training?.theory;
  const [id, setId] = useState(() => (nextTheory(progress) ?? THEORY[0]).id);
  const [run, setRun] = useState<number | null>(null);
  const [result, setResult] = useState<{ stars: LightStars; right: number; asked: number } | null>(null);
  const lesson = useRef<HTMLDivElement | null>(null);
  const test = useRef<HTMLHeadingElement | null>(null);
  if (!profile) return null;
  const chapter = THEORY.find((c) => c.id === id) ?? THEORY[0];
  const after = THEORY[THEORY.indexOf(chapter) + 1];
  const open = (c: TheoryChapter) => {
    setId(c.id);
    setRun(null);
    setResult(null);
    bring(lesson.current);
  };
  const start = () => {
    setResult(null);
    setRun(Date.now());
    bring(test.current);
  };
  const finish = (good: number, asked: number) => {
    const stars = lightStars({ asked, alone: good });
    setRun(null);
    setResult({ stars, right: good, asked });
    void updateTraining({ theory: { ...profile.training?.theory, [chapter.id]: Math.max(progress?.[chapter.id] ?? 0, stars) } });
  };
  return (
    <div className="learn">
      <nav aria-label={tr('Capitoli')} className="learn-path">
        <p className="small muted">{tr('Riusciti: {0} su {1}', theoryPassed(progress), THEORY.length)}</p>
        <ul>
          {THEORY.map((c) => {
            const s = progress?.[c.id] ?? 0;
            return (
              <li key={c.id}>
                <button type="button" aria-current={c.id === chapter.id ? 'step' : undefined} onClick={() => open(c)}>
                  <span className="light-name">{c.title}</span>
                  {s > 0 && <span role="img" aria-label={tr('{0} stelle su 3', s)}>{starText(s)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="stack light-lesson" ref={lesson}>
        <section aria-labelledby="theory-title">
          <div className="spread">
            <h2 id="theory-title">{chapter.title}</h2>
            <span className="badge info">{tr('Dal livello {0}', chapter.level)}</span>
          </div>
          {/* Durante la prova testo ed esempi spariscono: darebbero la risposta, e gli esempi spegnerebbero le sue luci. */}
          {run === null && (
            <div className="theory-text">
              {chapter.text.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          )}
          {run === null && (chapter.circle ? <Circle key={chapter.id} naming={profile.naming} /> : <Examples key={chapter.id} chapter={chapter} naming={profile.naming} />)}
        </section>
        <section aria-labelledby="theory-test">
          <h3 id="theory-test" ref={test}>{tr('Prova')}</h3>
          {result && (
            <div className={`banner ${result.stars >= 2 ? 'ok' : 'info'}`} role="status">
              <p>
                <span className="light-stars" role="img" aria-label={tr('{0} stelle su 3', result.stars)}>{starText(result.stars)}</span> {tr('{0} giuste su {1}', result.right, result.asked)}.{' '}
                {result.stars === 1 && tr('Riascolta gli esempi e riprova: le domande cambiano ogni volta.')}
              </p>
              <div className="row">
                {after && result.stars >= 2 && <button type="button" className="btn primary" onClick={() => open(after)}>{tr('Avanti: {0}', after.title)}</button>}
                <button type="button" className={`btn${result.stars === 1 ? ' primary' : ''}`} onClick={start}>{tr('Rifai')}</button>
              </div>
            </div>
          )}
          {run !== null ? (
            <Quiz key={run} chapter={chapter} onDone={finish} />
          ) : (
            !result && (
              <>
                <p>{tr('Poche domande, quasi tutte da suonare. Vale la nota in qualunque ottava; dopo due errori si accende la luce.')}</p>
                <button type="button" className="btn primary" onClick={start}>{tr('Inizia la prova')}</button>
              </>
            )
          )}
        </section>
      </div>
    </div>
  );
}

/** Invito alla teoria, nella pagina delle lezioni. */
export function TheoryCard() {
  const { profile, navigate } = useApp();
  const progress = profile?.training?.theory;
  const next = nextTheory(progress);
  const done = theoryPassed(progress);
  return (
    <section className="card" aria-labelledby="theory-card">
      <div className="spread">
        <h2 id="theory-card">{tr('Teoria da suonare')}</h2>
        {done > 0 && <span className="badge info">{tr('{0} di {1}', done, THEORY.length)}</span>}
      </div>
      <p>{tr('Perché una scala usa certi tasti neri, come nasce un accordo, che cosa dice l’armatura: si ascolta, si vede sui tasti e si risponde suonando.')}</p>
      <button type="button" className="btn" onClick={() => navigate({ name: 'train', tab: 'theory' })}>
        {done === 0 ? tr('Apri la teoria') : next ? tr('Continua: {0}', next.title) : tr('Ripassa')}
      </button>
    </section>
  );
}
