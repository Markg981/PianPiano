import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ASSESSMENT_CONFIG } from '../../config';
import { matchesTarget, targetKeys } from '../../content/lessons';
import type { FindTarget } from '../../content/lessons';
import { midiName } from '../../music/pitch';
import { useApp } from '../state';
import { demoKeyLetters } from '../../midi/demo';
import { oneOf, useMicHints } from '../useMicHints';
import { useDemoKeys } from './useDemoKeys';
import { VirtualKeyboard } from './VirtualKeyboard';
import { localeInfo, tr } from '../../i18n';

interface Props {
  targets: FindTarget[];
  onDone: (outcome: { found: number; asked: number }) => void;
  /** Chiamata a ogni nuova richiesta, per esempio per leggerla ad alta voce. */
  onAsk?: (prompt: string) => void;
}

type Phase = 'asking' | 'found' | 'revealed';

/**
 * "Trova il tasto": una richiesta alla volta. La tastiera qui non mostra i nomi delle note
 * (darebbero la risposta). Dopo due tentativi sbagliati la soluzione viene mostrata, senza
 * penalità: serve a imparare dove si trova il tasto.
 */
export function FindQuiz({ targets, onDone, onAsk }: Props) {
  const { hub, range, profile, hears } = useApp();
  const naming = profile?.naming ?? localeInfo().naming;
  const input = useSyncExternalStore(hub.subscribe, hub.getSnapshot);
  const [index, setIndex] = useState(0);
  const [, setTries] = useState(0);
  const [phase, setPhase] = useState<Phase>('asking');
  const [found, setFound] = useState(0);
  const [lastWrong, setLastWrong] = useState<number | null>(null);

  const target = targets[index];
  const askRef = useRef(onAsk);
  askRef.current = onAsk;
  useEffect(() => {
    if (target) askRef.current?.(target.prompt);
  }, [target]);
  const display = useMemo(() => {
    const low = Math.max(range.lowest, 48);
    const high = Math.min(range.highest, 84);
    // Un tasto preciso che la tastiera non ha (il Do centrale) deve almeno vedersi.
    const there = targets.every((t) => t.accept.midi === undefined || (t.accept.midi >= low && t.accept.midi <= high));
    return high - low >= 12 && there ? { low, high } : { low: 48, high: 84 };
  }, [range, targets]);
  const demoBase = useDemoKeys(hub, 60, display.low, display.high);
  // Dal microfono: il tasto richiesto (in qualunque ottava vada bene) viene riconosciuto con più sicurezza.
  useMicHints(phase === 'asking' && target ? oneOf(targetKeys(target, range.lowest, range.highest)) : null);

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
      <p className="player-status">{tr('Richiesta {0} di {1}', index + 1, targets.length)}</p>
      <p className="todo">{target.prompt}</p>

      <div className="feedback" aria-live="polite">
        {phase === 'asking' && lastWrong !== null && (
          <span className="bad">{tr('Hai premuto {0}: non è questo. {1}', midiName(lastWrong, naming), target.hint)}</span>
        )}
        {phase === 'found' && <span className="good">{tr('✓ Trovato.')}</span>}
        {phase === 'revealed' && (
          <span>{tr('Te lo mostro io: è il tasto segnato con «?». {0} Nessuna penalità: riproverai più avanti.', target.hint)}</span>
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
        demoBase={hears ? null : demoBase}
        onDown={(m) => hub.demoNoteOn(m)}
        onUp={(m) => hub.demoNoteOff(m)}
        ariaLabel={tr('Tastiera virtuale: premi il tasto richiesto sulla tua tastiera oppure qui')}
      />

      <div className="row" style={{ marginTop: 10 }}>
        {phase === 'asking' ? (
          <button type="button" className="btn small" onClick={() => setPhase('revealed')}>
            {tr('Non lo so, mostramelo')}
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={advance}>
            {index + 1 >= targets.length ? tr('Concludi') : tr('Avanti')}
          </button>
        )}
      </div>
      {!hears && (
        <p className="small muted">
          {tr('Modalità demo: tocca i tasti qui sopra oppure usa i tasti del computer indicati sui tasti ({0} e {1} cambiano ottava).', demoKeyLetters().down, demoKeyLetters().up)}
        </p>
      )}
    </div>
  );
}
