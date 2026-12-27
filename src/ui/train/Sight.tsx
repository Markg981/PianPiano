import { useMemo, useRef, useState } from 'react';
import type { AttemptResult } from '../../engine/types';
import { newSeed } from '../../training/random';
import { afterSight, MAX_SIGHT_LEVEL, SIGHT_LEVELS, sightPiece } from '../../training/sight';
import { PracticePlayer } from '../components/PracticePlayer';
import { useApp } from '../state';
import { tr } from '../../i18n';

export function Sight() {
  const { profile, updateTraining, recordAttempt, completeDaily } = useApp();
  const state = profile?.training?.sight ?? { level: 1, streak: 0 };
  // Il livello della frase resta fermo mentre la si suona, anche se il risultato lo cambia.
  const [piece, setPiece] = useState(() => ({ level: state.level, seed: newSeed() }));
  const [note, setNote] = useState<string | null>(null);
  const counted = useRef(false);
  const score = useMemo(() => sightPiece(piece.level, piece.seed), [piece]);

  const fresh = (level = state.level) => {
    counted.current = false;
    setNote(null);
    setPiece({ level, seed: newSeed() });
  };
  const onResult = (r: AttemptResult) => {
    void recordAttempt('training', `sight:${piece.level}`, tr('Lettura a prima vista, livello {0}', piece.level), r);
    // La seconda volta non è più «prima vista»: non sposta il livello.
    if (counted.current || !r.completed) return;
    counted.current = true;
    const next = afterSight({ level: piece.level, streak: state.streak }, r);
    void updateTraining({ sight: next });
    completeDaily('reading');
    setNote(
      next.level > piece.level ? tr('Due buone letture di fila: passi al livello {0}.', next.level) : next.level < piece.level ? tr('Torniamo un attimo al livello {0}, per ritrovare sicurezza.', next.level) : tr('Letta. Le prossime battute saranno diverse.'),
    );
  };

  return (
    <>
      <div className="row">
        <label>
          {tr('Livello')}{' '}
          <select
            className="inline"
            value={piece.level}
            onChange={(e) => {
              const level = Number(e.target.value);
              void updateTraining({ sight: { level, streak: 0 } });
              fresh(level);
            }}
          >
            {SIGHT_LEVELS.map((t, i) => (
              <option key={t} value={i + 1}>{tr('{0} di {1}: {2}', i + 1, MAX_SIGHT_LEVEL, t)}</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" onClick={() => fresh()}>
          {tr('Nuove battute')}
        </button>
      </div>
      <p className="small muted">
        {tr('Prima di partire guarda la prima nota, le alterazioni e il punto più difficile. Poi vai avanti senza tornare indietro.')}
      </p>
      {note && (
        <div className="banner info" role="status">
          <p>{note}</p>
          <button type="button" className="btn primary" onClick={() => fresh()}>
            {tr('Continua a leggere')}
          </button>
        </div>
      )}
      <PracticePlayer score={score} title={tr('Lettura, livello {0}', piece.level)} initial={{ mode: 'wait', view: 'both', aid: 3 }} onResult={onResult} />
    </>
  );
}
