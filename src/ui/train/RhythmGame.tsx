import { useCallback, useEffect, useMemo, useState } from 'react';
import { newSeed } from '../../training/random';
import { rhythmMatches, rhythmPattern } from '../../training/rhythm';
import { useApp } from '../state';
import { useMicHints } from '../useMicHints';
import { tr } from '../../i18n';

const BEAT = 0.6;
const NOTE = 72;

/** Ascolta un ritmo e ribattilo su un tasto qualsiasi, o sul pulsante. */
export function RhythmGame({ kid, level: fixed, onOutcome }: { kid?: boolean; level?: number; onOutcome?: (ok: boolean) => void }) {
  const { profile, updateTraining, hub, synth } = useApp();
  const level = profile?.training?.rhythm ?? 1;
  /** Nel viaggio dei bambini il livello lo decide la tappa. */
  const used = fixed ?? (kid ? 1 : level);
  const [round, setRound] = useState(() => ({ seed: newSeed(), level: used }));
  const [taps, setTaps] = useState<number[]>([]);
  const [streak, setStreak] = useState(0);
  const [sounding, setSounding] = useState(false);
  const pattern = useMemo(() => rhythmPattern(round.level, round.seed), [round]);
  const outcome = taps.length >= pattern.length ? rhythmMatches(pattern, taps) : null;

  const play = useCallback(() => {
    synth.ensure();
    setTaps([]);
    let at = 0;
    const events = pattern.map((d) => {
      const e = { midi: NOTE, startSec: at * BEAT, durSec: Math.min(0.3, d * BEAT * 0.7) };
      at += d;
      return e;
    });
    setSounding(synth.playNotes(events, () => setSounding(false)));
  }, [pattern, synth]);
  useEffect(() => () => synth.stopPreview(), [synth]);

  // Finché il ritmo suona i colpi non contano: chi batte insieme non viene penalizzato.
  const tap = useCallback(
    (at: number) => {
      if (!sounding) setTaps((t) => (t.length < pattern.length ? [...t, at] : t));
    },
    [sounding, pattern.length],
  );
  useEffect(() => hub.onNote((e) => e.type === 'noteOn' && tap(e.timeMs)), [hub, tap]);
  // Dal microfono qui conta ogni colpo, qualunque nota sia.
  useMicHints(!sounding && outcome === null ? { midis: [], any: true } : null);

  useEffect(() => {
    if (outcome === null) return;
    onOutcome?.(outcome);
    const n = outcome ? streak + 1 : 0;
    if (!kid && n >= 3 && level < 4) {
      void updateTraining({ rhythm: level + 1 });
      setStreak(0);
    } else setStreak(n);
    // Una volta per esito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome]);

  return (
    <section className={kid ? 'kid-game' : 'player'}>
      {!kid && <p className="player-status">{tr('Livello {0} di 4', round.level)}</p>}
      <div className="beats" aria-label={tr('{0} colpi su {1}', taps.length, pattern.length)} role="img">
        {pattern.map((d, i) => (
          <i key={i} className={i < taps.length ? 'on' : undefined} style={{ flexGrow: d }} />
        ))}
      </div>
      <div className={`feedback${outcome === null ? '' : outcome ? ' good' : ' bad'}`} role="status">
        {outcome === null ? (sounding ? tr('Ascolta…') : '') : outcome ? tr('✓ Proprio così') : tr('Non ancora: riascoltalo e riprova.')}
      </div>
      <div className="row">
        <button type="button" className={kid ? 'kid-go' : 'btn primary'} onClick={play} disabled={sounding}>
          {taps.length || outcome !== null ? tr('Riascolta') : tr('Ascolta')}
        </button>
        {outcome && (
          <button
            type="button"
            className={kid ? 'kid-tab' : 'btn primary'}
            onClick={() => {
              setTaps([]);
              setRound({ seed: newSeed(), level: used });
            }}
          >
            {tr('Un altro ritmo')}
          </button>
        )}
      </div>
      <button
        type="button"
        className="tap-pad"
        disabled={sounding}
        onPointerDown={(e) => tap(e.timeStamp)}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            tap(e.timeStamp);
          }
        }}
      >
        {kid ? tr('Batti qui!') : tr('Batti qui, o su un tasto qualsiasi')}
      </button>
    </section>
  );
}
