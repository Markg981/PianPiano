import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ASSESSMENT_CONFIG } from '../../config';
import { matchesTarget, targetKeys } from '../../content/lessons';
import type { FindTarget } from '../../content/lessons';
import { midiName } from '../../music/pitch';
import { useApp } from '../state';
import { useDemoKeys } from './useDemoKeys';
import { VirtualKeyboard } from './VirtualKeyboard';

interface Props {
  targets: FindTarget[];
  onDone: (outcome: { found: number; asked: number }) => void;
}

type Phase = 'asking' | 'found' | 'revealed';

/**
 * "Trova il tasto": una richiesta alla volta. La tastiera qui non mostra i nomi delle note
 * (darebbero la risposta). Dopo due tentativi sbagliati la soluzione viene mostrata, senza
 * penalità: serve a imparare dove si trova il tasto.
 */
export function FindQuiz({ targets, onDone }: Props) {
  const { hub, range, profile, midi } = useApp();
  const naming = profile?.naming ?? 'it';
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);
  const [index, setIndex] = useState(0);
  const [, setTries] = useState(0);
  const [phase, setPhase] = useState<Phase>('asking');
  const [found, setFound] = useState(0);
  const [lastWrong, setLastWrong] = useState<number | null>(null);

  const target = targets[index];
  const display = useMemo(() => {
    const low = Math.max(range.lowest, 48);
    const high = Math.min(range.highest, 84);
    return high - low >= 12 ? { low, high } : { low: 48, high: 84 };
  }, [range]);
  const demoBase = useDemoKeys(hub, 60, display.low, display.high);

  useEffect(() => {
    if (phase !== 'asking' || !target) return;
    return hub.onNote((e) => {
      if (e.type !== 'noteOn') return;
      if (matchesTarget(target, e.midi)) {
        setFound((n) => n + 1);
        setLastWrong(null);
        setPhase('found');
        return;
      }
      setLastWrong(e.midi);
      setTries((t) => {
        const next = t + 1;
        if (next >= ASSESSMENT_CONFIG.findTries) setPhase('revealed');
        return next;
      });
    });
  }, [hub, phase, target]);

  const solution = useMemo(
    () => (phase === 'revealed' && target ? targetKeys(target, display.low, display.high) : []),
    [phase, target, display],
  );

  if (!target) return null;

  const advance = () => {
    const last = index + 1 >= targets.length;
    if (last) {
      onDone({ found, asked: targets.length });
      return;
    }
    setIndex(index + 1);
    setTries(0);
    setLastWrong(null);
    setPhase('asking');
  };

  return (
    <div className="player">
      <p className="player-status">
        Richiesta {index + 1} di {targets.length}
      </p>
      <p className="todo">{target.prompt}</p>

      <div className="feedback" aria-live="polite">
        {phase === 'asking' && lastWrong !== null && (
          <span className="bad">
            Hai premuto {midiName(lastWrong, naming)}: non è questo. {target.hint}
          </span>
        )}
        {phase === 'found' && <span className="good">✓ Trovato.</span>}
        {phase === 'revealed' && (
          <span>
            Te lo mostro io: è il tasto segnato con «?». {target.hint} Nessuna penalità: riproverai più avanti.
          </span>
        )}
      </div>

      <VirtualKeyboard
        low={display.low}
        high={display.high}
        range={range}
        held={input.held}
        highlight={solution}
        wrong={phase === 'asking' ? lastWrong : null}
        labels="off"
        naming={naming}
        demoBase={midi.connected ? null : demoBase}
        onDown={(m) => hub.demoNoteOn(m)}
        onUp={(m) => hub.demoNoteOff(m)}
        ariaLabel="Tastiera virtuale: premi il tasto richiesto sulla tua tastiera oppure qui"
      />

      <div className="row" style={{ marginTop: 10 }}>
        {phase === 'asking' ? (
          <button type="button" className="btn small" onClick={() => setPhase('revealed')}>
            Non lo so, mostramelo
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={advance}>
            {index + 1 >= targets.length ? 'Concludi' : 'Avanti'}
          </button>
        )}
      </div>
      {!midi.connected && (
        <p className="small muted">
          Modalità demo: tocca i tasti qui sopra oppure usa i tasti del computer indicati sui tasti (Z e X cambiano
          ottava).
        </p>
      )}
    </div>
  );
}
