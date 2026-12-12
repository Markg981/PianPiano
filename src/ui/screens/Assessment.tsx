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

type Stage = 'find' | 'sequence' | 'rhythm' | 'summary';
type Collected = Omit<AssessmentInput, 'kind' | 'experience'>;

const STAGES: Array<{ id: Stage; label: string }> = [
  { id: 'find', label: '1 · Trova i tasti' },
  { id: 'sequence', label: '2 · Imita la sequenza' },
  { id: 'rhythm', label: '3 · Segui il battito' },
  { id: 'summary', label: 'Esito' },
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
    void recordAttempt('assessment', 'assessment/sequence', 'Valutazione: imita la sequenza', r);
  };

  const onRhythm = (r: AttemptResult) => {
    setData((d) => ({ ...d, rhythmOnTime: r.onTime, rhythmTotal: r.expectedNotes }));
    setStageDone(true);
    void recordAttempt('assessment', 'assessment/rhythm', 'Valutazione: segui il battito', r);
  };

  const unitTitle = outcome ? UNITS.find((u) => u.unit === outcome.suggestedUnit)?.title : null;

  return (
    <div className="stack">
      <div className="spread">
        <h1>Valutazione iniziale</h1>
        {stage !== 'summary' && (
          <button
            type="button"
            className="btn ghost"
            onClick={() => void conclude({ kind: 'zero', experience: profile.experience })}
          >
            Interrompi e parto da zero
          </button>
        )}
      </div>
      <ol className="stepper" aria-label="Prove della valutazione">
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
          <h2>Trova i tasti</h2>
          <p className="muted">
            Ti chiedo alcuni tasti, uno alla volta. Se non lo sai va benissimo: è proprio ciò che serve sapere.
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
              Salta questa prova
            </button>
          </p>
        </div>
      )}

      {stage === 'sequence' && (
        <div className="card">
          <h2>Imita la sequenza</h2>
          <p className="muted">
            Premi «Ascolta», poi suona le stesse note seguendo i tasti evidenziati. Il cursore aspetta te: qui il ritmo
            non conta.
          </p>
          <PracticePlayer
            score={sequenceScore}
            title="Imita la sequenza"
            lockMode
            initial={{ mode: 'wait', view: 'keys', labels: 'names' }}
            onResult={onSequence}
          />
          <div className="row">
            <button type="button" className={stageDone ? 'btn primary' : 'btn ghost'} onClick={() => go('rhythm')}>
              {stageDone ? 'Avanti' : 'Salta questa prova'}
            </button>
          </div>
        </div>
      )}

      {stage === 'rhythm' && (
        <div className="card">
          <h2>Segui il battito</h2>
          <p className="muted">
            Premi «Avvia», ascolta il conteggio e poi premi un tasto qualsiasi a ogni clic, per otto battiti. Conta solo
            il momento in cui premi.
          </p>
          <PracticePlayer
            score={rhythmScore}
            title="Segui il battito"
            lockMode
            anyPitch
            allowScore={false}
            initial={{ mode: 'timed', view: 'keys', bpm: ASSESSMENT_RHYTHM_BPM, labels: 'off' }}
            onResult={onRhythm}
          />
          <div className="row">
            <button type="button" className={stageDone ? 'btn primary' : 'btn ghost'} onClick={() => go('summary')}>
              {stageDone ? 'Vedi l’esito' : 'Salta questa prova'}
            </button>
          </div>
        </div>
      )}

      {stage === 'summary' && outcome && (
        <div className="card accent">
          <h2>
            Punto di partenza proposto: unità {outcome.suggestedUnit}
            {unitTitle ? ` · ${unitTitle}` : ''}
          </h2>
          <p>{outcome.reason}</p>
          <ul className="stat-list">
            <li>
              <b>{outcome.keysAsked ? `${outcome.keysFound ?? 0} su ${outcome.keysAsked}` : '—'}</b>
              Tasti trovati
            </li>
            <li>
              <b>{outcome.sequenceTotal ? `${outcome.sequenceCorrect ?? 0} su ${outcome.sequenceTotal}` : '—'}</b>
              Note della sequenza
            </li>
            <li>
              <b>{outcome.rhythmTotal ? `${outcome.rhythmOnTime ?? 0} su ${outcome.rhythmTotal}` : '—'}</b>
              Tocchi a tempo
            </li>
          </ul>
          <p className="small muted">
            «—» indica una prova saltata. Dita e postura non sono state valutate: l'app riceve solo quali tasti premi e
            quando. Puoi cambiare l'unità di partenza in ogni momento dalle Impostazioni.
          </p>
          <button type="button" className="btn primary" onClick={() => navigate({ name: 'dashboard' })}>
            Vai alla tua prossima lezione
          </button>
        </div>
      )}
    </div>
  );
}
