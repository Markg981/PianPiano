import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { previewEvents } from '../../audio/synth';
import { buildScore } from '../../content/dsl';
import { findLesson, LESSONS, UNITS } from '../../content/lessons';
import type { Exercise, Lesson } from '../../content/lessons';
import { agePlan, lessonBpm } from '../../course/ages';
import type { AttemptResult } from '../../engine/types';
import type { AgeBand, LessonProgress } from '../../storage/types';
import { FindQuiz } from '../components/FindQuiz';
import { lessonTips } from '../../content/instrument-tips';
import { lessonFit, soloOf, traitsOf } from '../../instruments/fit';
import { FitPlayer } from '../components/FitPlayer';
import { tone } from '../labels';
import { useApp } from '../state';
import { tr } from '../../i18n';

const STEP_LABELS = [tr('1 · Spiegazione'), tr('2 · Esercizio guidato'), tr('3 · Mini-verifica'), tr('4 · Fatto')];

interface RunnerProps {
  exercise: Exercise;
  title: string;
  /** La fascia d'età sceglie un tempo più comodo per le mani piccole. */
  band: AgeBand;
  onResult: (result: AttemptResult, partial: boolean) => void;
  onQuiz: (outcome: { found: number; asked: number }) => void;
}

/** Un esercizio è un dato: lo stesso motore di pratica dei brani lo esegue. */
function ExerciseRunner({ exercise, title, band, onResult, onQuiz }: RunnerProps) {
  const score = useMemo(() => (exercise.kind === 'find' ? null : buildScore(exercise.spec)), [exercise]);
  const solo = useMemo(() => (exercise.kind === 'play' ? soloOf(exercise.spec) : undefined), [exercise]);
  if (exercise.kind === 'find') return <FindQuiz targets={exercise.targets} onDone={onQuiz} />;
  if (!score) return null;
  if (exercise.kind === 'rhythm') {
    return (
      <FitPlayer
        score={score}
        title={title}
        lockMode
        anyPitch
        initial={{ mode: 'timed', bpm: lessonBpm(exercise.bpm, band) }}
        onResult={onResult}
      />
    );
  }
  return (
    <FitPlayer
      score={score}
      solo={solo}
      title={title}
      lockMode
      initial={{ mode: exercise.mode, view: exercise.view, labels: exercise.labels, bpm: lessonBpm(exercise.bpm ?? exercise.spec.tempo, band) }}
      onResult={onResult}
    />
  );
}

export function LessonView({ lessonId }: { lessonId: string }) {
  const { navigate } = useApp();
  const lesson = findLesson(lessonId);
  if (!lesson) {
    return (
      <div className="stack">
        <h1>{tr('Lezione non trovata')}</h1>
        <button type="button" className="btn" onClick={() => navigate({ name: 'lessons' })}>
          {tr('Torna alle lezioni')}
        </button>
      </div>
    );
  }
  return <LessonBody key={lesson.id} lesson={lesson} />;
}

function LessonBody({ lesson }: { lesson: Lesson }) {
  const { profile, instrument, range, lessonProgress, library, synth, recordAttempt, saveLessonProgress, completeDaily, navigate } = useApp();
  const [step, setStep] = useState(0);
  const [exerciseDone, setExerciseDone] = useState(false);
  const [checkDone, setCheckDone] = useState(false);
  const [playing, setPlaying] = useState(false);

  const current = lessonProgress.find((p) => p.lessonId === lesson.id) ?? null;
  const currentRef = useRef<LessonProgress | null>(current);
  currentRef.current = current ?? currentRef.current;

  const exampleScore = useMemo(() => (lesson.example ? buildScore(lesson.example) : null), [lesson]);

  useEffect(() => () => synth.stopPreview(), [synth]);

  const profileId = profile?.id ?? null;
  const save = useCallback(
    async (patch: Partial<LessonProgress>) => {
      if (!profileId) return;
      const base = currentRef.current;
      const next: LessonProgress = {
        profileId,
        lessonId: lesson.id,
        status: base?.status ?? 'started',
        attempts: base?.attempts ?? 0,
        lastView: base?.lastView ?? null,
        lastBpm: base?.lastBpm ?? null,
        completedAt: base?.completedAt ?? null,
        ...patch,
        updatedAt: Date.now(),
      };
      currentRef.current = next;
      await saveLessonProgress(next);
    },
    [profileId, lesson.id, saveLessonProgress],
  );

  if (!profile) return null;

  const t = tone(profile.ageBand);
  const unit = UNITS.find((u) => u.unit === lesson.unit);
  const childText = agePlan(profile).text === 'child';
  const paragraphs = childText && lesson.explanationChild ? lesson.explanationChild : lesson.explanation;
  const intro = (e: Exercise) => (childText ? (e.introChild ?? e.intro) : e.intro);
  const completed = current?.status === 'completed';
  const tips = lessonTips(lesson.id, traitsOf(instrument, range), range);
  const fit = lessonFit(lesson, range);
  const index = LESSONS.findIndex((l) => l.id === lesson.id);
  const following = index >= 0 ? (LESSONS[index + 1] ?? null) : null;
  const suggestedPiece = lesson.suggestedPieceId ? library.find((p) => p.id === lesson.suggestedPieceId) : undefined;

  const goTo = (next: number) => {
    synth.stopPreview();
    setPlaying(false);
    if (next >= 1 && !currentRef.current) void save({});
    setStep(next);
  };

  const markCompleted = () => {
    const base = currentRef.current;
    void save({ status: 'completed', completedAt: base?.completedAt ?? Date.now() });
  };

  const listen = () => {
    if (!exampleScore) return;
    if (playing) {
      synth.stopPreview();
      setPlaying(false);
      return;
    }
    synth.ensure();
    setPlaying(synth.playNotes(previewEvents(exampleScore), () => setPlaying(false)));
  };

  const onAttempt = (which: 'exercise' | 'check') => (r: AttemptResult, partial: boolean) => {
    void recordAttempt(
      'lesson',
      lesson.id,
      `${lesson.title} · ${which === 'check' ? tr('mini-verifica') : tr('esercizio')}`,
      r,
    );
    const base = currentRef.current;
    const patch: Partial<LessonProgress> = { attempts: (base?.attempts ?? 0) + 1, lastView: r.view, lastBpm: r.bpm };
    if (which === 'check' && r.completed && !partial) {
      patch.status = 'completed';
      patch.completedAt = base?.completedAt ?? Date.now();
      completeDaily('new', lesson.id);
    }
    void save(patch);
    if (partial) return;
    if (which === 'exercise') setExerciseDone(true);
    else if (r.completed) setCheckDone(true);
  };

  const onQuiz = (which: 'exercise' | 'check') => () => {
    const base = currentRef.current;
    const patch: Partial<LessonProgress> = { attempts: (base?.attempts ?? 0) + 1 };
    if (which === 'check') {
      patch.status = 'completed';
      patch.completedAt = base?.completedAt ?? Date.now();
      completeDaily('new', lesson.id);
    }
    void save(patch);
    // Il quiz ha già il suo pulsante «Concludi»: porta direttamente al passo successivo.
    if (which === 'exercise') {
      setExerciseDone(true);
      goTo(2);
    } else {
      setCheckDone(true);
      goTo(3);
    }
  };

  return (
    <div className="stack">
      <div className="spread">
        <div>
          <p className="small muted">{tr('Unità {0}{1} · circa {2} minuti', lesson.unit, unit ? ` · ${unit.title}` : '', lesson.minutes)}</p>
          <h1>{lesson.title}</h1>
        </div>
        <button type="button" className="btn ghost" onClick={() => navigate({ name: 'lessons' })}>
          {tr('Tutte le lezioni')}
        </button>
      </div>

      <ol className="stepper" aria-label={tr('Passi della lezione')}>
        {STEP_LABELS.map((label, i) => (
          <li key={label} aria-current={i === step ? 'step' : undefined} className={i < step ? 'done' : undefined}>
            {label}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section className="card">
          <p>
            <b>{tr('Obiettivo:')}</b> {lesson.goal}
          </p>
          {paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {(tips.length > 0 || fit.kind !== 'whole') && (
            <div className="key-tips">
              <b>{tr('Sulla tua tastiera')}</b>
              {fit.kind === 'octave' && <p>{tr('Qualche tasto manca: negli esercizi suonerai le stesse note in un’altra ottava, e l’app ti dirà quale.')}</p>}
              {fit.kind === 'hands' && <p>{tr('Le due mani insieme non ci stanno: le farai una alla volta.')}</p>}
              {fit.kind === 'fold' && <p>{tr('Con pochi tasti alcune note si suonano nell’ottava più vicina che hai. La melodia salta un po’, ma i nomi e l’ordine delle note sono quelli giusti.')}</p>}
              {tips.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </div>
          )}
          {lesson.notMeasured && (
            <div className="banner info">
              <p>
                <b>{tr('Cosa l’app non valuta:')}</b> {lesson.notMeasured}
              </p>
            </div>
          )}
          <div className="row">
            {exampleScore && (
              <button type="button" className="btn" onClick={listen} aria-pressed={playing}>
                {playing ? tr('Ferma l’esempio') : tr('Ascolta l’esempio')}
              </button>
            )}
            <button type="button" className="btn primary" onClick={() => goTo(1)}>
              {tr('Vai all’esercizio')}
            </button>
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="card">
          <h2>{tr('Esercizio guidato')}</h2>
          <p>{intro(lesson.exercise)}</p>
          <ExerciseRunner
            key="exercise"
            exercise={lesson.exercise}
            band={profile.ageBand}
            title={tr('{0} · esercizio', lesson.title)}
            onResult={onAttempt('exercise')}
            onQuiz={onQuiz('exercise')}
          />
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => goTo(0)}>
              {tr('Torna alla spiegazione')}
            </button>
            <button type="button" className={exerciseDone ? 'btn primary' : 'btn'} onClick={() => goTo(2)}>
              {exerciseDone ? tr('Vai alla mini-verifica') : tr('Salta alla mini-verifica')}
            </button>
          </div>
          <p className="small muted">{t.noPenalty}</p>
        </section>
      )}

      {step === 2 && (
        <section className="card">
          <h2>{tr('Mini-verifica')}</h2>
          <p>{intro(lesson.check)}</p>
          <p className="small muted">
            {tr('Serve a capire se puoi andare avanti, non a darti un voto: la lezione risulta completata quando arrivi in fondo, anche con qualche errore.')}
          </p>
          <ExerciseRunner
            key="check"
            exercise={lesson.check}
            band={profile.ageBand}
            title={tr('{0} · mini-verifica', lesson.title)}
            onResult={onAttempt('check')}
            onQuiz={onQuiz('check')}
          />
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => goTo(1)}>
              {tr('Torna all’esercizio')}
            </button>
            <button type="button" className={checkDone || completed ? 'btn primary' : 'btn'} onClick={() => goTo(3)}>
              {checkDone || completed ? tr('Concludi la lezione') : tr('Vai alla conclusione senza verifica')}
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="card accent">
          {completed ? (
            <h2>{tr('✓ {0} Lezione completata', t.wellDone)}</h2>
          ) : (
            <>
              <h2>{tr('Lezione non ancora completata')}</h2>
              <p>
                {tr('Non hai portato a termine la mini-verifica. Puoi tornarci, oppure segnare tu la lezione come completata se conosci già l’argomento.')}
              </p>
              <div className="row">
                <button type="button" className="btn" onClick={() => goTo(2)}>
                  {tr('Fai la mini-verifica')}
                </button>
                <button type="button" className="btn ghost" onClick={markCompleted}>
                  {tr('Segna come completata')}
                </button>
              </div>
            </>
          )}
          <p>
            <b>{tr('Consiglio per dopo:')}</b> {lesson.advice}
          </p>
          <div className="row">
            {following && (
              <button
                type="button"
                className="btn primary"
                onClick={() => navigate({ name: 'lesson', id: following.id })}
              >{tr('Prossima lezione: {0}', following.title)}</button>
            )}
            {suggestedPiece && (
              <button
                type="button"
                className="btn"
                onClick={() => navigate({ name: 'practice', pieceId: suggestedPiece.id })}
              >{tr('Suona «{0}»', suggestedPiece.title)}</button>
            )}
            <button type="button" className="btn ghost" onClick={() => navigate({ name: 'dashboard' })}>
              {tr('Torna a Oggi')}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
