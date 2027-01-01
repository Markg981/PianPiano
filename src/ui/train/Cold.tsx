import { useMemo, useState } from 'react';
import type { AttemptResult } from '../../engine/types';
import { excerpt } from '../../training/excerpt';
import { stagePassed } from '../../training/learn';
import { newSeed } from '../../training/random';
import { addMistakes } from '../../training/review';
import { coldKey, coldStart } from '../../training/study';
import { PracticePlayer } from '../components/PracticePlayer';
import { useApp } from '../state';
import { usePiece } from '../usePiece';
import { tr } from '../../i18n';

/** «A freddo»: una frase a caso di un brano già finito, senza riscaldamento. Gli errori vanno nel ripasso. */
export function Cold() {
  const { library, pieceProgress, savePieceProgress, recordAttempt, navigate } = useApp();
  // La frase si sceglie una volta: i risultati salvati non devono cambiarla mentre si suona.
  const [turn, setTurn] = useState(() => ({ n: 0, pick: coldStart(pieceProgress, library, newSeed()) }));
  const [memory, setMemory] = useState(false);
  const [verdict, setVerdict] = useState<string | null>(null);
  const range = turn.pick?.range;
  const { piece, progress, score } = usePiece(turn.pick?.piece.id);
  const cut = useMemo(() => (score && range ? excerpt(score, range) : null), [score, range]);

  if (!piece || !cut || !range || !progress) {
    return (
      <>
        <p>{tr('Qui servono brani che hai già suonato fino in fondo, lunghi almeno due frasi. Finiscine uno e torna.')}</p>
        <button type="button" className="btn primary" onClick={() => navigate({ name: 'library' })}>{tr('Vai alla libreria')}</button>
      </>
    );
  }
  const a = cut.measures[0].number;
  const b = cut.measures[cut.measures.length - 1].number;
  const label = a === b ? tr('battuta {0}', a) : tr('battute {0}–{1}', a, b);
  const another = () => {
    setVerdict(null);
    setTurn((t) => ({ n: t.n + 1, pick: coldStart(pieceProgress, library, newSeed(), t.pick ? coldKey(t.pick) : undefined) }));
  };
  const onResult = (r: AttemptResult) => {
    void recordAttempt('training', `cold:${piece.id}:${range.start}`, tr('{0}: a freddo, {1}', piece.title, label), r);
    // Conta solo la prima volta: dalla seconda non è più «a freddo».
    if (verdict !== null || !r.completed) return;
    const ok = stagePassed(r);
    if (!ok) void savePieceProgress({ ...progress, reviews: addMistakes(progress.reviews ?? [], r, Date.now(), range.start) });
    setVerdict(ok ? tr('Sicuro anche a freddo.') : tr('Qui c’è un punto debole: è normale, e adesso sai dov’è. I punti deboli tornano nel ripasso.'));
  };
  return (
    <>
      <p>{tr('Chi studia sempre dall’inizio conosce bene solo l’inizio. Suona questa frase subito, senza provarla: se sbagli vai avanti.')}</p>
      <div className="spread">
        <h2>{tr('«{0}», {1}', piece.title, label)}</h2>
        <div className="seg" role="group" aria-label={tr('Come vuoi suonarla')}>
          <button type="button" aria-pressed={!memory} onClick={() => setMemory(false)}>{tr('Con lo spartito')}</button>
          <button type="button" aria-pressed={memory} onClick={() => setMemory(true)}>{tr('A memoria')}</button>
        </div>
      </div>
      {verdict && (
        <div className="banner info" role="status">
          <p>{verdict}</p>
          <button type="button" className="btn primary" onClick={another}>{tr('Un’altra frase')}</button>
        </div>
      )}
      <PracticePlayer
        key={`${turn.n}:${memory}`}
        score={cut}
        title={`${piece.title}, ${label}`}
        pieceId={piece.id}
        lockMode
        initial={memory ? { mode: 'wait', view: 'keys', aid: 1, lights: 'none', labels: 'off' } : { mode: 'wait', view: 'both', aid: 3, lights: 'none' }}
        onResult={onResult}
      />
      {!verdict && (
        <button type="button" className="btn small" onClick={another}>{tr('Un’altra frase')}</button>
      )}
    </>
  );
}
