import { useMemo, useRef, useState } from 'react';
import type { AttemptResult } from '../../engine/types';
import { fitScore, folded, moved, type Fit } from '../../instruments/fit';
import type { Hand, Score } from '../../music/model';
import { keyCount } from '../../music/range';
import { PracticePlayer, type Props as PlayerProps } from './PracticePlayer';
import { useApp } from '../state';
import { tr } from '../../i18n';

/** «Un'ottava più in alto», detto per intero: così ogni lingua ha la sua frase. */
export function shiftText(shift: number): string {
  const n = Math.abs(shift) / 12;
  if (shift > 0) return n === 1 ? tr('un’ottava più in alto') : tr('{0} ottave più in alto', n);
  return n === 1 ? tr('un’ottava più in basso') : tr('{0} ottave più in basso', n);
}

export function FoldNote() {
  const { range } = useApp();
  return <p className="fit-note">{tr('La tua tastiera ha {0} tasti: le note che mancano si suonano nell’ottava più vicina che hai. Lo spartito resta com’è.', keyCount(range))}</p>;
}
/** Avviso per brani e ritagli adattati senza dividere le mani. */
export function FitNote({ fit }: { fit: Fit }) {
  const { range } = useApp();
  if (fit.kind === 'fold') return <FoldNote />;
  if (fit.kind !== 'octave') return null;
  return <p className="fit-note">{tr('La tua tastiera ha {0} tasti e qui ne servirebbero altri: suona le stesse note {1}. Lo spartito resta com’è.', keyCount(range), shiftText(fit.shift))}</p>;
}

interface Props extends Omit<PlayerProps, 'onResult' | 'written'> {
  /** Costruisce la parte di una mano sola, per le tastiere dove due mani non ci stanno. */
  solo?: (hand: Hand) => Score;
  /** `partial`: a mani separate, manca ancora l'altra mano. */
  onResult?: (result: AttemptResult, partial: boolean) => void;
}

/**
 * Il lettore, adattato alla tastiera di chi studia: se delle note mancano si suona un'ottava più
 * in là, con lo spartito scritto com'era; se due mani non ci stanno si fanno una alla volta.
 */
export function FitPlayer({ solo, onResult, ...props }: Props) {
  const { range } = useApp();
  const { score, anyPitch, simple } = props;
  const fit = useMemo(() => (anyPitch ? ({ kind: 'whole' } as const) : fitScore(score, range, solo)), [anyPitch, score, range, solo]);
  const [hand, setHand] = useState<Hand>('R');
  const finished = useRef(new Set<Hand>());
  const part = useMemo(() => {
    if (fit.kind === 'octave') return { play: moved(score, fit.shift), written: score };
    if (fit.kind === 'hands' && solo) {
      const s = solo(hand);
      return { play: moved(s, fit.shifts[hand]), written: s };
    }
    if (fit.kind === 'fold') {
      const s = fit.hands && solo ? solo(hand) : score;
      return { play: folded(s, range), written: s };
    }
    return { play: score, written: undefined };
  }, [fit, score, solo, hand, range]);
  const split = fit.kind === 'hands' || (fit.kind === 'fold' && fit.hands);

  const result = (r: AttemptResult) => {
    if (split && r.completed) finished.current.add(hand);
    onResult?.(r, split && finished.current.size < 2);
  };

  return (
    <>
      {fit.kind === 'octave' && (
        <p className="fit-note">
          {simple
            ? tr('La tua tastiera è piccola: suona le stesse note {0}.', shiftText(fit.shift))
            : tr('La tua tastiera ha {0} tasti e qui ne servirebbero altri: suona le stesse note {1}. Lo spartito resta com’è.', keyCount(range), shiftText(fit.shift))}
        </p>
      )}
      {fit.kind === 'fold' && part.play.notes.some((n, i) => n.midi !== part.written?.notes[i].midi) && <FoldNote />}
      {split && (
        <div className="fit-note spread">
          <p>
            {simple
              ? tr('La tua tastiera è piccola: suona una mano alla volta.')
              : tr('Con {0} tasti le due mani non ci stanno insieme: falle una alla volta. L’esercizio vale quando le hai suonate tutte e due.', keyCount(range))}
            {fit.kind === 'hands' && fit.shifts[hand] !== 0 && ` ${tr('Questa mano si suona {0}.', shiftText(fit.shifts[hand]))}`}
          </p>
          <div className="seg" role="group" aria-label={tr('Mani da esercitare')}>
            <button type="button" aria-pressed={hand === 'R'} onClick={() => setHand('R')}>{tr('Destra')}</button>
            <button type="button" aria-pressed={hand === 'L'} onClick={() => setHand('L')}>{tr('Sinistra')}</button>
          </div>
        </div>
      )}
      <PracticePlayer key={split ? hand : 'all'} {...props} score={part.play} written={part.written} onResult={result} />
    </>
  );
}
