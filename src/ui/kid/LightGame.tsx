import { useCallback, useEffect, useRef, useState } from 'react';
import { midiName } from '../../music/pitch';
import { KID_LIGHTS, LightDrill, lightStars, type KidLight } from '../../training/lights';
import { newSeed } from '../../training/random';
import { useApp } from '../state';
import { useMicAccept } from '../useMicHints';
import { Steps } from './activities';
import { KID_HIGH, KID_LOW, KidKeyboard } from './KidKeyboard';
import { Bubble, useNoteOn } from './parts';
import { localeInfo, tr } from '../../i18n';

const KID_LAG_MS = 400;

/** Le lucine: sei giochi in cui la luce aiuta sempre meno. */
export function LightGame({ onPlayed }: { onPlayed: () => void }) {
  const { profile, updateTraining } = useApp();
  const progress = profile?.training?.lights ?? {};
  const [open, setOpen] = useState<{ game: KidLight; run: number } | null>(null);
  const [won, setWon] = useState<number | null>(null);

  if (open) {
    const at = KID_LIGHTS.indexOf(open.game);
    const next = KID_LIGHTS[at + 1];
    if (won !== null) {
      return (
        <div className="kid-game">
          <Bubble text={won === 3 ? tr('Tre stelle! Sei più veloce della luce!') : tr('Bravo! Ci riprovi per vincere più stelle?')} mood="happy">
            {next && (
              <button type="button" className="kid-go" onClick={() => { setWon(null); setOpen({ game: next, run: Date.now() }); }}>
                {tr('Avanti')}
              </button>
            )}
            <button type="button" className={next ? 'kid-again' : 'kid-go'} onClick={() => { setWon(null); setOpen({ ...open, run: Date.now() }); }}>
              {tr('Ancora')}
            </button>
          </Bubble>
          <p className="light-won" role="img" aria-label={tr('{0} stelle su 3', won)}>{'★'.repeat(won)}{'☆'.repeat(3 - won)}</p>
          <button type="button" className="kid-tab kid-wide" onClick={() => { setWon(null); setOpen(null); }}>{tr('Tutte le lucine')}</button>
        </div>
      );
    }
    return (
      <Round
        key={`${open.game.id}:${open.run}`}
        game={open.game}
        onDone={(stars) => {
          void updateTraining({ lights: { ...progress, [open.game.id]: Math.max(progress[open.game.id] ?? 0, stars) } });
          onPlayed();
          setWon(stars);
        }}
      />
    );
  }
  return (
    <div className="kid-game">
      <Bubble small text={tr('Giochiamo con le lucine! Quale scegli?')} />
      <div className="kid-songs">
        {KID_LIGHTS.map((g) => {
          const s = progress[g.id] ?? 0;
          return (
            <button key={g.id} type="button" className="btn" onClick={() => setOpen({ game: g, run: Date.now() })}>
              {g.title}
              {s > 0 && <span role="img" aria-label={tr('{0} stelle su 3', s)}> {'★'.repeat(s)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Round({ game, onDone }: { game: KidLight; onDone: (stars: 1 | 2 | 3) => void }) {
  const { synth, profile } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const [drill] = useState(() => new LightDrill(game.rounds(newSeed()), game.mode, performance.now(), { anyOctave: true, lagMs: KID_LAG_MS * 3 }));
  const [view, setView] = useState(() => drill.view(performance.now()));
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const refresh = useCallback(() => {
    const t = performance.now();
    drill.tick(t);
    const v = drill.view(t);
    setView((old) => (JSON.stringify(old) === JSON.stringify(v) ? old : v));
  }, [drill]);
  useNoteOn((midi) => {
    drill.noteOn(midi, performance.now());
    refresh();
  });
  useEffect(() => {
    const id = window.setInterval(refresh, 40);
    return () => window.clearInterval(id);
  }, [refresh]);
  useEffect(() => {
    if (view.phase === 'done') doneRef.current(lightStars(view.outcome));
  }, [view.phase, view.outcome]);

  const round = drill.current;
  const showing = view.phase === 'show';
  useEffect(() => {
    if (!showing || !round) return;
    synth.playNotes(round.keys.map((k, i) => ({ midi: k.midi, startSec: i * 0.8, durSec: 0.6 })));
    return () => synth.stopPreview();
  }, [showing, round, synth]);
  const wanted = view.phase === 'ask' ? round?.keys[view.played.length]?.midi : undefined;
  useMicAccept(wanted === undefined ? null : (m) => (m - wanted) % 12 === 0);

  const name = round ? midiName(round.keys[0].midi, naming) : '';
  const say =
    view.phase === 'ok'
      ? view.helped ? tr('Giusto!') : tr('Sì!')
      : game.mode === 'recall'
        ? showing ? (view.round === 0 ? game.say : tr('Guarda le lucine…')) : tr('Adesso tocca a te!')
        : game.cue === 'name'
          ? view.round === 0 ? `${game.say} ${tr('Trova il {0}!', name)}` : tr('Trova il {0}!', name)
          : game.say;
  const wrong = view.wrong === null ? null : view.wrong >= KID_LOW && view.wrong <= KID_HIGH ? view.wrong : KID_LOW + (((view.wrong % 12) + 12) % 12);
  return (
    <div className="kid-game">
      <Bubble small text={say} mood={view.phase === 'ok' ? 'happy' : view.wrong !== null ? 'think' : 'idle'} />
      <Steps total={view.rounds} done={view.round + (view.phase === 'ok' ? 1 : 0)} />
      <KidKeyboard lit={view.lit.map((k) => k.midi)} labels={game.cue === 'name' ? 'none' : 'names'} wrong={view.phase === 'ask' ? wrong : null} />
    </div>
  );
}
