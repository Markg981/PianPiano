import { useMemo, useState } from 'react';
import type { AttemptResult } from '../../engine/types';
import { adapted } from '../../instruments/fit';
import { dueReviews } from '../../training/daily';
import { excerpt } from '../../training/excerpt';
import { stagePassed } from '../../training/learn';
import { afterReview, INTERVALS } from '../../training/review';
import { FitNote } from '../components/FitPlayer';
import { PracticePlayer } from '../components/PracticePlayer';
import { plural } from '../labels';
import { useApp } from '../state';
import { usePiece } from '../usePiece';
import { tr } from '../../i18n';

const PER_SESSION = 6;

/** Ripasso: i passaggi in scadenza, uno dopo l'altro. */
export function ReviewScreen() {
  const { library, pieceProgress, savePieceProgress, recordAttempt, completeDaily, navigate, range } = useApp();
  // La coda si decide all'ingresso: i risultati la aggiornano per i giorni successivi, non per ora.
  const [queue] = useState(() => dueReviews(pieceProgress, library, Date.now()).slice(0, PER_SESSION));
  const [at, setAt] = useState(0);
  const [verdict, setVerdict] = useState<string | null>(null);
  const current = queue[at];
  const { piece, progress, score } = usePiece(current?.piece.id);
  const cut = useMemo(() => (score && current ? excerpt(score, { start: current.item.start, end: current.item.end }) : null), [score, current]);

  const onKeys = useMemo(() => (cut ? adapted(cut, range) : null), [cut, range]);

  if (!current || !piece || !cut || !onKeys || !progress) {
    const upcoming = pieceProgress.flatMap((p) => p.reviews ?? []).length;
    return (
      <div className="stack">
        <h1>{queue.length ? tr('Ripasso finito') : tr('Niente da ripassare oggi')}</h1>
        <p>
          {upcoming
            ? tr('{0} nei prossimi giorni.', plural(upcoming, tr('passaggio tornerà'), tr('passaggi torneranno')))
            : tr('Quando sbagli un passaggio in un brano, lo ritrovi qui il giorno dopo.')}
        </p>
        <button type="button" className="btn primary" onClick={() => navigate({ name: 'dashboard' })}>
          {tr('Torna a Oggi')}
        </button>
      </div>
    );
  }

  const { item } = current;
  const a = cut.measures[0].number;
  const b = cut.measures[cut.measures.length - 1].number;
  const label = a === b ? tr('battuta {0}', a) : tr('battute {0}–{1}', a, b);
  const advance = () => {
    if (at + 1 >= queue.length) completeDaily('review');
    setAt(at + 1);
    setVerdict(null);
    window.scrollTo(0, 0);
  };
  const onResult = (r: AttemptResult) => {
    void recordAttempt('training', `review:${piece.id}:${item.id}`, tr('{0}: ripasso, {1}', piece.title, label), r);
    // Conta la prima esecuzione: le ripetizioni servono a te, non spostano la data.
    if (verdict !== null || r.loop !== null) return;
    void savePieceProgress({ ...progress, reviews: afterReview(progress.reviews ?? [], item.id, r, Date.now()) });
    const days = INTERVALS[item.box + 1];
    setVerdict(
      !stagePassed(r)
        ? tr('Ancora incerto: te lo ripropongo domani.')
        : days === undefined
          ? tr('È sicuro: esce dal ripasso.')
          : tr('Bene: lo rivedi tra {0} giorni.', days),
    );
  };

  return (
    <div className="stack">
      <div className="spread">
        <div>
          <h1>{tr('Ripasso')}</h1>
          <p className="muted">{tr('{0} di {1}: «{2}», {3}', at + 1, queue.length, piece.title, label)}</p>
        </div>
        <button type="button" className="btn ghost" onClick={advance}>
          {tr('Salta')}
        </button>
      </div>
      <FitNote fit={onKeys.fit} />
      {verdict && (
        <div className="banner info" role="status">
          <p>{verdict}</p>
          <button type="button" className="btn primary" onClick={advance}>
            {at + 1 >= queue.length ? tr('Concludi') : tr('Passaggio successivo')}
          </button>
        </div>
      )}
      <PracticePlayer
        key={`${piece.id}:${item.id}`}
        score={onKeys.play}
        written={onKeys.written}
        title={`${piece.title}, ${label}`}
        pieceId={piece.id}
        // Prima le note, poi (dal secondo ripasso) anche il ritmo e con meno aiuti.
        initial={{ mode: item.box === 0 ? 'wait' : 'timed', hands: item.hands, bpm: item.bpm, aid: item.box === 0 ? 1 : 2 }}
        onResult={onResult}
      />
    </div>
  );
}
