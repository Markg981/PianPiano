import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { midiName } from '../../music/pitch';
import { afterEar, EAR_KINDS, earQuestion, MAX_EAR_LEVEL, type EarKind } from '../../training/ear';
import { fitMidis } from '../../training/lights';
import { newSeed } from '../../training/random';
import { useDemoKeys } from '../components/useDemoKeys';
import { VirtualKeyboard } from '../components/VirtualKeyboard';
import { useApp } from '../state';
import { useMicHints } from '../useMicHints';
import { localeInfo, tr } from '../../i18n';

const ROUND = 5;

export function Ear() {
  const { profile, updateTraining, completeDaily, hub, synth, hears, range } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const [kind, setKind] = useState<EarKind>('note');
  const level = profile?.training?.ear?.[kind] ?? 1;
  const [round, setRound] = useState(() => ({ seed: newSeed(), level, index: 0, right: 0 }));
  const [typed, setTyped] = useState<number[]>([]);
  const [misses, setMisses] = useState(0);
  const [state, setState] = useState<'ask' | 'right' | 'shown'>('ask');
  const [message, setMessage] = useState('');
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);
  const q = useMemo(() => {
    const made = earQuestion(kind, round.level, round.seed + round.index);
    if (made.answer.length === 0) return made;
    // Si risponde suonando: domanda e risposta devono stare sui tasti che ci sono.
    const heard = made.play.flatMap((p) => p.midis);
    const all = fitMidis([...heard, ...made.answer], range);
    let i = 0;
    return { ...made, play: made.play.map((p) => ({ ...p, midis: p.midis.map(() => all[i++]) })), answer: all.slice(heard.length) };
  }, [kind, round.level, round.seed, round.index, range]);
  const finished = round.index >= ROUND;
  const demoBase = useDemoKeys(hub, 60, 48, 84, q.answer.length > 0);
  const wanted = state === 'ask' && !finished ? q.answer[typed.length] : undefined;
  useMicHints(wanted === undefined ? null : { midis: [wanted] });

  const play = useCallback(() => {
    synth.ensure();
    synth.playNotes(q.play.flatMap((p) => p.midis.map((m) => ({ midi: m, startSec: p.at, durSec: p.dur }))));
  }, [q, synth]);
  useEffect(() => () => synth.stopPreview(), [synth, q]);

  const settle = (ok: boolean) => {
    setState(ok ? 'right' : 'shown');
    // Vale come giusta anche al secondo tentativo: conta aver corretto a orecchio.
    if (ok && misses <= 1) setRound((r) => ({ ...r, right: r.right + 1 }));
  };

  useEffect(() => {
    if (state !== 'ask' || finished || q.answer.length === 0) return;
    return hub.onNote((e) => {
      if (e.type !== 'noteOn') return;
      const want = q.answer[typed.length];
      if (e.midi === want) {
        const list = [...typed, e.midi];
        setTyped(list);
        setMessage(list.length < q.answer.length ? tr('Giusta. Ne mancano {0}.', q.answer.length - list.length) : '');
        if (list.length === q.answer.length) settle(true);
        return;
      }
      setTyped([]);
      setMisses(misses + 1);
      setMessage(tr('{0} è troppo {1}.{2}', midiName(e.midi, naming), e.midi > want ? tr('acuta: cerca più a sinistra') : tr('grave: cerca più a destra'), q.answer.length > 1 ? tr(' Ricomincia dalla prima.') : ''));
      if (misses + 1 >= 5) settle(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, finished, q, typed, misses, hub, naming]);

  const clean = () => {
    setTyped([]);
    setMisses(0);
    setMessage('');
    setState('ask');
  };
  const restart = (k: EarKind) => {
    setKind(k);
    setRound({ seed: newSeed(), level: profile?.training?.ear?.[k] ?? 1, index: 0, right: 0 });
    clean();
  };
  const next = () => {
    if (round.index + 1 >= ROUND) {
      void updateTraining({ ear: { ...profile?.training?.ear, [kind]: afterEar(round.level, round.right, ROUND) } });
      completeDaily('ear');
    }
    setRound((r) => ({ ...r, index: r.index + 1 }));
    clean();
  };
  const choose = (i: number) => {
    if (i !== q.correct) setMessage(tr('Era «{0}»: riascoltalo sapendo la risposta.', q.choices![q.correct!]));
    settle(i === q.correct);
  };

  const info = EAR_KINDS.find((k) => k.kind === kind)!;
  return (
    <>
      <div className="seg" role="group" aria-label={tr('Esercizio d’orecchio')}>
        {EAR_KINDS.map((k) => (
          <button key={k.kind} type="button" aria-pressed={k.kind === kind} onClick={() => restart(k.kind)}>
            {k.title}
          </button>
        ))}
      </div>
      <section className="player">
        <p className="player-status">{tr('Livello {0} di {1}{2}', round.level, MAX_EAR_LEVEL, finished ? '' : tr(', domanda {0} di {1}', round.index + 1, ROUND))}</p>
        {finished ? (
          <>
            <p className="todo">{tr('{0} giuste su {1}', round.right, ROUND)}</p>
            <p>{level > round.level ? tr('Sali al livello {0}.', level) : level < round.level ? tr('Riprendi dal livello {0}.', level) : tr('Ancora un giro e l’orecchio si abitua.')}</p>
            <button type="button" className="btn primary" onClick={() => restart(kind)}>{tr('Altre {0} domande', ROUND)}</button>
          </>
        ) : (
          <>
            <p>{info.text}</p>
            <div className="row">
              <button type="button" className={`btn${state === 'ask' ? ' primary' : ''}`} onClick={play}>
                {tr('Ascolta')}
              </button>
              {state !== 'ask' && (
                <button type="button" className="btn primary" onClick={next}>
                  {round.index + 1 >= ROUND ? tr('Vedi il risultato') : tr('Avanti')}
                </button>
              )}
              {state === 'ask' && q.answer.length > 0 && (
                <button type="button" className="btn ghost" onClick={() => settle(false)}>
                  {tr('Mostrami la risposta')}
                </button>
              )}
            </div>
            <div className={`feedback${state === 'right' ? ' good' : ''}`} aria-live="polite">
              {state === 'right' ? tr('✓ Giusto') : message || (state === 'shown' && q.answer.length ? tr('Era {0}.', q.answer.map((m) => midiName(m, naming)).join(', ')) : '')}
            </div>
            {q.choices ? (
              <div className="row">
                {q.choices.map((c, i) => (
                  <button key={c} type="button" className="btn answer" disabled={state !== 'ask'} onClick={() => choose(i)}>
                    {c}
                  </button>
                ))}
              </div>
            ) : (
              <VirtualKeyboard
                low={48}
                high={84}
                range={range}
                held={input.held}
                done={typed}
                highlight={state === 'shown' ? [...new Set(q.answer)] : []}
                labels="names"
                naming={naming}
                demoBase={hears ? null : demoBase}
                onDown={(m) => hub.demoNoteOn(m)}
                onUp={(m) => hub.demoNoteOff(m)}
                ariaLabel={tr('Tastiera virtuale: ritrova qui le note ascoltate')}
              />
            )}
          </>
        )}
      </section>
    </>
  );
}
