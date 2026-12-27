import { useMemo, useState } from 'react';
import {
  ASSESSMENT_FIND,
  ASSESSMENT_RHYTHM,
  ASSESSMENT_RHYTHM_BPM,
  ASSESSMENT_SEQUENCE,
  evaluateAssessment,
} from '../../content/assessment';
import type { AssessmentInput } from '../../content/assessment';
import { buildScore } from '../../content/dsl';
import { UNITS } from '../../content/lessons';
import type { AttemptResult } from '../../engine/types';
import type { AssessmentOutcome } from '../../storage/types';
import { FindQuiz } from '../components/FindQuiz';
import { PracticePlayer } from '../components/PracticePlayer';
import { useApp } from '../state';
import { tr } from '../../i18n';

type Stage = 'find' | 'sequence' | 'rhythm' | 'summary';
type Collected = Omit<AssessmentInput, 'kind' | 'experience'>;

const STAGES: Array<{ id: Stage; label: string }> = [
  { id: 'find', label: tr('1 · Trova i tasti') },
  { id: 'sequence', label: tr('2 · Imita la sequenza') },
  { id: 'rhythm', label: tr('3 · Segui il battito') },
  { id: 'summary', label: tr('Esito') },
];

/**
 * Valutazione iniziale facoltativa (2–5 minuti). Ogni prova si può saltare; l'esito è
 * una proposta di unità di partenza con la sua spiegazione, mai un voto.
 */
export function Assessment() {
  const { profile, updateProfile, recordAttempt, navigate } = useApp();
  const [stage, setStage] = useState<Stage>('find');
  const [data, setData] = useState<Collected>({});
  const [stageDone, setStageDone] = useState(false);
  const [outcome, setOutcome] = useState<AssessmentOutcome | null>(null);

  const sequenceScore = useMemo(() => buildScore(ASSESSMENT_SEQUENCE), []);
  const rhythmScore = useMemo(() => buildScore(ASSESSMENT_RHYTHM), []);

  if (!profile) return null;

  const conclude = async (input: AssessmentInput) => {
    const result = evaluateAssessment(input);
    await updateProfile({ assessment: result, startUnit: Math.max(0, result.suggestedUnit - 1) });
    setOutcome(result);
    setStage('summary');
  };

  const go = (next: Stage, collected: Collected = data) => {
    setStageDone(false);
    if (next === 'summary') void conclude({ kind: 'done', experience: profile.experience, ...collected });
    else setStage(next);
  };

  const onSequence = (r: AttemptResult) => {
    setData((d) => ({ ...d, sequenceCorrect: r.correctNotes, sequenceTotal: r.expectedNotes, sequenceWrong: r.wrongNotes }));
    setStageDone(true);
    void recordAttempt('assessment', 'assessment/sequence', tr('Valutazione: imita la sequenza'), r);
  };

  const onRhythm = (r: AttemptResult) => {
    setData((d) => ({ ...d, rhythmOnTime: r.onTime, rhythmTotal: r.expectedNotes }));
    setStageDone(true);
    void recordAttempt('assessment', 'assessment/rhythm', tr('Valutazione: segui il battito'), r);
  };

  const unitTitle = outcome ? UNITS.find((u) => u.unit === outcome.suggestedUnit)?.title : null;

  return (
    <div className="stack">
      <div className="spread">
        <h1>{tr('Valutazione iniziale')}</h1>
        {stage !== 'summary' && (
          <button
            type="button"
            className="btn ghost"
            onClick={() => void conclude({ kind: 'zero', experience: profile.experience })}
          >
            {tr('Interrompi e parto da zero')}
          </button>
        )}
      </div>
      <ol className="stepper" aria-label={tr('Prove della valutazione')}>
        {STAGES.map((s, i) => (
          <li
            key={s.id}
            aria-current={s.id === stage ? 'step' : undefined}
            className={STAGES.findIndex((x) => x.id === stage) > i ? 'done' : undefined}
          >
            {s.label}
          </li>
        ))}
      </ol>

      {stage === 'find' && (
        <div className="card">
          <h2>{tr('Trova i tasti')}</h2>
          <p className="muted">
            {tr('Ti chiedo alcuni tasti, uno alla volta. Se non lo sai va benissimo: è proprio ciò che serve sapere.')}
          </p>
          <FindQuiz
            targets={ASSESSMENT_FIND}
            onDone={(o) => {
              const collected = { ...data, keysFound: o.found, keysAsked: o.asked };
              setData(collected);
              go('sequence', collected);
            }}
          />
          <p>
            <button type="button" className="btn ghost" onClick={() => go('sequence')}>
              {tr('Salta questa prova')}
            </button>
          </p>
        </div>
      )}

      {stage === 'sequence' && (
        <div className="card">
          <h2>{tr('Imita la sequenza')}</h2>
          <p className="muted">
            {tr('Premi «Ascolta», poi suona le stesse note seguendo i tasti evidenziati. Il cursore aspetta te: qui il ritmo non conta.')}
          </p>
          <PracticePlayer
            score={sequenceScore}
            title={tr('Imita la sequenza')}
            lockMode
            initial={{ mode: 'wait', view: 'keys', labels: 'names' }}
            onResult={onSequence}
          />
          <div className="row">
            <button type="button" className={stageDone ? 'btn primary' : 'btn ghost'} onClick={() => go('rhythm')}>
              {stageDone ? tr('Avanti') : tr('Salta questa prova')}
            </button>
          </div>
        </div>
      )}

      {stage === 'rhythm' && (
        <div className="card">
          <h2>{tr('Segui il battito')}</h2>
          <p className="muted">
            {tr('Premi «Avvia», ascolta il conteggio e poi premi un tasto qualsiasi a ogni clic, per otto battiti. Conta solo il momento in cui premi.')}
          </p>
          <PracticePlayer
            score={rhythmScore}
            title={tr('Segui il battito')}
            lockMode
            anyPitch
            allowScore={false}
            initial={{ mode: 'timed', view: 'keys', bpm: ASSESSMENT_RHYTHM_BPM, labels: 'off' }}
            onResult={onRhythm}
          />
          <div className="row">
            <button type="button" className={stageDone ? 'btn primary' : 'btn ghost'} onClick={() => go('summary')}>
              {stageDone ? tr('Vedi l’esito') : tr('Salta questa prova')}
            </button>
          </div>
        </div>
      )}

      {stage === 'summary' && outcome && (
        <div className="card accent">
          <h2>{tr('Punto di partenza proposto: unità {0}{1}', outcome.suggestedUnit, unitTitle ? ` · ${unitTitle}` : '')}</h2>
          <p>{outcome.reason}</p>
          <ul className="stat-list">
            <li>
              <b>{outcome.keysAsked ? tr('{0} su {1}', outcome.keysFound ?? 0, outcome.keysAsked) : '—'}</b>
              {tr('Tasti trovati')}
            </li>
            <li>
              <b>{outcome.sequenceTotal ? tr('{0} su {1}', outcome.sequenceCorrect ?? 0, outcome.sequenceTotal) : '—'}</b>
              {tr('Note della sequenza')}
            </li>
            <li>
              <b>{outcome.rhythmTotal ? tr('{0} su {1}', outcome.rhythmOnTime ?? 0, outcome.rhythmTotal) : '—'}</b>
              {tr('Tocchi a tempo')}
            </li>
          </ul>
          <p className="small muted">
            {tr('«—» indica una prova saltata. Dita e postura non sono state valutate: l\'app riceve solo quali tasti premi e quando. Puoi cambiare l\'unità di partenza in ogni momento dalle Impostazioni.')}
          </p>
          <button type="button" className="btn primary" onClick={() => navigate({ name: 'dashboard' })}>
            {tr('Vai alla tua prossima lezione')}
          </button>
        </div>
      )}
    </div>
  );
}
