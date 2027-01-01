import { useMemo, useRef, useState } from 'react';
import type { AttemptResult } from '../../engine/types';
import { hasSequenceIssues } from '../../music/model';
import { buildSteps, handOfStaff, hasBothHands } from '../../music/timeline';
import { writtenScore } from '../../music/form';
import { excerpt } from '../../training/excerpt';
import { learnStages, stagePassed, type LearnStage } from '../../training/learn';
import { adapted } from '../../instruments/fit';
import type { LightExercise } from '../../training/lights';
import { blockRounds, handGroups } from '../../training/study';
import { addMistakes } from '../../training/review';
import { FitNote } from '../components/FitPlayer';
import { PracticePlayer } from '../components/PracticePlayer';
import { DrillPlay } from '../train/LightPlay';
import { useApp } from '../state';
import { emptyProgress, usePiece } from '../usePiece';
import { lower, tr } from '../../i18n';

/** «Impara a pezzi»: una frase alla volta, una mano alla volta, poi tutto insieme. */
export function LearnScreen({ pieceId }: { pieceId: string }) {
  const { profile, savePieceProgress, recordAttempt, completeDaily, navigate, range } = useApp();
  const { piece, progress, score: full } = usePiece(pieceId);
  // Si impara sul brano com'è scritto: un tratto con il ritornello si studia una volta sola.
  const score = useMemo(() => (full ? writtenScore(full) : full), [full]);
  const stages = useMemo(() => (score ? learnStages(score, hasBothHands(score)) : []), [score]);
  const done = useMemo(() => new Set(progress?.learn?.done ?? []), [progress]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const progressRef = useRef(progress);
  progressRef.current = progress ?? progressRef.current;

  // Tappa aperta: quella scelta, o la prima da fare quando si entra.
  const [first] = useState(() => stages.find((s) => !done.has(s.id))?.id ?? stages[0]?.id);
  const stage = stages.find((s) => s.id === (chosen ?? first)) ?? stages[0];
  /** «Accordo e poi note»: prepara la mano prima di suonare la frase. Ha senso una mano alla volta. */
  const [block, setBlock] = useState<'off' | 'on' | 'done'>('off');
  const cut = useMemo(() => (score && stage ? excerpt(score, stage.range) : null), [score, stage]);

  /** Il tratto sui tasti che ci sono: se mancano, in un'altra ottava, con lo spartito com'è scritto. */
  const onKeys = useMemo(() => (cut ? adapted(cut, range) : null), [cut, range]);

  const blocks = useMemo((): (LightExercise & { kind: 'drill' }) | null => {
    if (!cut || !onKeys || !stage || stage.phrase === null || stage.mode !== 'wait') return null;
    const hand = stage.hands === 'both' ? (hasBothHands(cut) ? null : handOfStaff(cut, cut.notes.find((n) => !n.rest)?.staff ?? 1)) : stage.hands;
    if (!hand) return null;
    const groups = handGroups(buildSteps(onKeys.play, stage.hands), hand);
    return groups.length ? { id: `block:${stage.id}`, title: '', goal: '', kind: 'drill', mode: 'on', cue: 'light', rounds: () => blockRounds(groups, hand) } : null;
  }, [cut, onKeys, stage]);

  if (!profile || !piece || !score || !stage || !cut) {
    return (
      <div className="stack">
        <h1>{tr('Brano non trovato')}</h1>
        <button type="button" className="btn" onClick={() => navigate({ name: 'library' })}>
          {tr('Torna alla libreria')}
        </button>
      </div>
    );
  }

  const next = stages.find((s) => !done.has(s.id) && s.id !== stage.id);
  const bars = (s: Pick<LearnStage, 'range'>) => {
    const a = score.measures[s.range.start].number;
    const b = score.measures[s.range.end].number;
    return a === b ? tr('battuta {0}', a) : tr('battute {0}–{1}', a, b);
  };
  const open = (id: string) => {
    setChosen(id);
    setOutcome(null);
    setBlock('off');
    window.scrollTo(0, 0);
  };

  const onResult = (r: AttemptResult) => {
    void recordAttempt('training', `learn:${piece.id}:${stage.id}`, `${piece.title}: ${lower(stage.title)}, ${bars(stage)}`, r);
    const asked = r.loop === null && r.mode === stage.mode && r.bpm >= (stage.mode === 'timed' ? stage.bpm : 0) && (r.hands === stage.hands || !hasBothHands(cut));
    const ok = asked && stagePassed(r);
    const base = progressRef.current ?? emptyProgress(profile.id, piece.id);
    const whole = stage.phrase === null;
    const nextProgress = {
      ...base,
      attempts: base.attempts + 1,
      lastPlayedAt: Date.now(),
      completedTimed: base.completedTimed || (ok && whole),
      learn: { done: ok ? [...new Set([...(base.learn?.done ?? []), stage.id])] : (base.learn?.done ?? []) },
      reviews: whole ? addMistakes(base.reviews ?? [], r, Date.now(), stage.range.start) : base.reviews,
    };
    progressRef.current = nextProgress;
    void savePieceProgress(nextProgress);
    if (ok) completeDaily('new', piece.id);
    setOutcome({
      id: stage.id,
      ok,
      text: ok
        ? tr('Tappa superata.')
        : !asked
          ? stage.mode === 'timed'
            ? tr('Per superare la tappa suona il passaggio ({0}) dall’inizio alla fine, ad almeno {1} BPM, con le mani indicate.', bars(stage), stage.bpm)
            : tr('Per superare la tappa suona il passaggio ({0}) dall’inizio alla fine, con le mani indicate.', bars(stage))
          : stage.mode === 'timed'
            ? tr('Quasi. Servono 85 note giuste su 100 e la maggior parte a tempo: riprova, anche rallentando per scaldarti.')
            : tr('Quasi. Ci sono stati ancora diversi tasti sbagliati: rifalla con calma.'),
    });
  };

  const groups: Array<{ title: string; note: string; items: LearnStage[] }> = [];
  for (const s of stages) {
    const title = s.phrase === null ? tr('Tutto il brano') : tr('Frase {0}', s.phrase + 1);
    const last = groups[groups.length - 1];
    if (last?.title === title) last.items.push(s);
    else groups.push({ title, note: s.phrase === null ? '' : bars(s), items: [s] });
  }

  return (
    <div className="stack">
      <div className="spread">
        <div>
          <h1>{tr('Impara «{0}»', piece.title)}</h1>
          <p className="muted">{tr('{0} tappe su {1}. Una frase alla volta{2}.', done.size, stages.length, hasBothHands(score) ? tr(': prima una mano, poi l’altra, poi insieme') : tr(': prima le note, poi il tempo'))}</p>
        </div>
        <button type="button" className="btn ghost" onClick={() => navigate({ name: 'practice', pieceId: piece.id })}>
          {tr('Suona il brano intero')}
        </button>
      </div>
      {hasSequenceIssues(score) && (
        <p className="small muted">{tr('Questo brano ha ritornelli o salti: qui le battute si studiano nell’ordine in cui sono scritte.')}</p>
      )}

      <div className="learn">
        <nav aria-label={tr('Tappe')} className="learn-path">
          {groups.map((g) => (
            <details key={g.title} open={g.items.some((s) => s.id === stage.id)}>
              <summary>
                {g.title} <span className="small muted">{g.note}</span>
                {g.items.every((s) => done.has(s.id)) && <span className="learn-ok"> ✓</span>}
              </summary>
              <ul>
                {g.items.map((s) => (
                  <li key={s.id}>
                    <button type="button" aria-current={s.id === stage.id ? 'step' : undefined} onClick={() => open(s.id)}>
                      <span aria-hidden="true">{done.has(s.id) ? '✓' : '○'}</span>
                      {s.title}
                      {done.has(s.id) && <span className="visually-hidden"> {tr('(superata)')}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </nav>
        <div>
          <h2>
            {stage.title}, {bars(stage)}
          </h2>
          {outcome?.id === stage.id && (
            <div className={`banner ${outcome.ok ? 'ok' : 'info'}`} role="status">
              <p>{outcome.text}</p>
              {outcome.ok &&
                (next ? (
                  <button type="button" className="btn primary" onClick={() => open(next.id)}>{tr('Avanti: {0}, {1}', lower(next.title), bars(next))}</button>
                ) : (
                  <p>{tr('Hai finito il percorso: ora il brano è tuo.')}</p>
                ))}
            </div>
          )}
          {onKeys && <FitNote fit={onKeys.fit} />}
          {blocks && block !== 'on' && (
            <div className="block-study">
              <p>
                <b>{tr('Accordo e poi note')}</b>{' '}
                {block === 'done'
                  ? tr('La mano conosce le posizioni: adesso suona la frase.')
                  : tr('Prima premi insieme le note vicine, per trovare la posizione della mano, poi una alla volta. Le luci ti dicono quali.')}
              </p>
              <button type="button" className="btn small" onClick={() => setBlock('on')}>{block === 'done' ? tr('Rifai') : tr('Prepara la mano')}</button>
            </div>
          )}
          {blocks && block === 'on' ? (
            <>
              <DrillPlay key={blocks.id} exercise={blocks} onDone={() => setBlock('done')} />
              <button type="button" className="btn small" onClick={() => setBlock('off')}>{tr('Torna alla frase')}</button>
            </>
          ) : (
          <PracticePlayer
            key={stage.id}
            score={onKeys?.play ?? cut}
            written={onKeys?.written}
            title={`${piece.title}, ${bars(stage)}`}
            pieceId={piece.id}
            lockMode
            initial={{ mode: stage.mode, hands: stage.hands, bpm: stage.bpm, aid: stage.aid }}
            onResult={onResult}
          />
          )}
        </div>
      </div>
    </div>
  );
}
