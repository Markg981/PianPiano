import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { previewEvents } from '../../audio/synth';
import { buildScore } from '../../content/dsl';
import { findLesson, LESSONS, UNITS } from '../../content/lessons';
import type { Exercise, Lesson } from '../../content/lessons';
import type { AttemptResult } from '../../engine/types';
import type { LessonProgress } from '../../storage/types';
import { FindQuiz } from '../components/FindQuiz';
import { PracticePlayer } from '../components/PracticePlayer';
import { tone } from '../labels';
import { useApp } from '../state';

const STEP_LABELS = ['1 · Spiegazione', '2 · Esercizio guidato', '3 · Mini-verifica', '4 · Fatto'];

interface RunnerProps {
  exercise: Exercise;
  title: string;
  onResult: (result: AttemptResult) => void;
  onQuiz: (outcome: { found: number; asked: number }) => void;
}

/** Un esercizio è un dato: lo stesso motore di pratica dei brani lo esegue. */
function ExerciseRunner({ exercise, title, onResult, onQuiz }: RunnerProps) {
  const score = useMemo(() => (exercise.kind === 'find' ? null : buildScore(exercise.spec)), [exercise]);
  if (exercise.kind === 'find') return <FindQuiz targets={exercise.targets} onDone={onQuiz} />;
  if (!score) return null;
  if (exercise.kind === 'rhythm') {
    return (
      <PracticePlayer
        score={score}
        title={title}
        lockMode
        anyPitch
        initial={{ mode: 'timed', bpm: exercise.bpm }}
        onResult={onResult}
      />
    );
  }
  return (
    <PracticePlayer
      score={score}
      title={title}
      lockMode
      initial={{ mode: exercise.mode, view: exercise.view, labels: exercise.labels, bpm: exercise.bpm }}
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
        <h1>Lezione non trovata</h1>
        <button type="button" className="btn" onClick={() => navigate({ name: 'lessons' })}>
          Torna alle lezioni
        </button>
      </div>
    );
  }
  return <LessonBody key={lesson.id} lesson={lesson} />;
}

function LessonBody({ lesson }: { lesson: Lesson }) {
  const { profile, lessonProgress, library, synth, recordAttempt, saveLessonProgress, navigate } = useApp();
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
  const paragraphs = profile.ageBand === 'child' && lesson.explanationChild ? lesson.explanationChild : lesson.explanation;
  const completed = current?.status === 'completed';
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

  const onAttempt = (which: 'exercise' | 'check') => (r: AttemptResult) => {
    void recordAttempt(
      'lesson',
      lesson.id,
      `${lesson.title} · ${which === 'check' ? 'mini-verifica' : 'esercizio'}`,
      r,
    );
    const base = currentRef.current;
    const patch: Partial<LessonProgress> = { attempts: (base?.attempts ?? 0) + 1, lastView: r.view, lastBpm: r.bpm };
    if (which === 'check' && r.completed) {
      patch.status = 'completed';
      patch.completedAt = base?.completedAt ?? Date.now();
    }
    void save(patch);
    if (which === 'exercise') setExerciseDone(true);
    else if (r.completed) setCheckDone(true);
  };

  const onQuiz = (which: 'exercise' | 'check') => () => {
    const base = currentRef.current;
    const patch: Partial<LessonProgress> = { attempts: (base?.attempts ?? 0) + 1 };
    if (which === 'check') {
      patch.status = 'completed';
      patch.completedAt = base?.completedAt ?? Date.now();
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
          <p className="small muted">
            Unità {lesson.unit}
            {unit ? ` · ${unit.title}` : ''} · circa {lesson.minutes} minuti
          </p>
          <h1>{lesson.title}</h1>
        </div>
        <button type="button" className="btn ghost" onClick={() => navigate({ name: 'lessons' })}>
          Tutte le lezioni
        </button>
      </div>

      <ol className="stepper" aria-label="Passi della lezione">
        {STEP_LABELS.map((label, i) => (
          <li key={label} aria-current={i === step ? 'step' : undefined} className={i < step ? 'done' : undefined}>
            {label}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <section className="card">
          <p>
            <b>Obiettivo:</b> {lesson.goal}
          </p>
          {paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {lesson.notMeasured && (
            <div className="banner info">
              <p>
                <b>Cosa l’app non valuta:</b> {lesson.notMeasured}
              </p>
            </div>
          )}
          <div className="row">
            {exampleScore && (
              <button type="button" className="btn" onClick={listen} aria-pressed={playing}>
                {playing ? 'Ferma l’esempio' : 'Ascolta l’esempio'}
              </button>
            )}
            <button type="button" className="btn primary" onClick={() => goTo(1)}>
              Vai all’esercizio
            </button>
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="card">
          <h2>Esercizio guidato</h2>
          <p>{lesson.exercise.intro}</p>
          <ExerciseRunner
            key="exercise"
            exercise={lesson.exercise}
            title={`${lesson.title} · esercizio`}
            onResult={onAttempt('exercise')}
            onQuiz={onQuiz('exercise')}
          />
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => goTo(0)}>
              Torna alla spiegazione
            </button>
            <button type="button" className={exerciseDone ? 'btn primary' : 'btn'} onClick={() => goTo(2)}>
              {exerciseDone ? 'Vai alla mini-verifica' : 'Salta alla mini-verifica'}
            </button>
          </div>
          <p className="small muted">{t.noPenalty}</p>
        </section>
      )}

      {step === 2 && (
        <section className="card">
          <h2>Mini-verifica</h2>
          <p>{lesson.check.intro}</p>
          <p className="small muted">
            Serve a capire se puoi andare avanti, non a darti un voto: la lezione risulta completata quando arrivi in
            fondo, anche con qualche errore.
          </p>
          <ExerciseRunner
            key="check"
            exercise={lesson.check}
            title={`${lesson.title} · mini-verifica`}
            onResult={onAttempt('check')}
            onQuiz={onQuiz('check')}
          />
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => goTo(1)}>
              Torna all’esercizio
            </button>
            <button type="button" className={checkDone || completed ? 'btn primary' : 'btn'} onClick={() => goTo(3)}>
              {checkDone || completed ? 'Concludi la lezione' : 'Vai alla conclusione senza verifica'}
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="card accent">
          {completed ? (
            <h2>✓ {t.wellDone} Lezione completata</h2>
          ) : (
            <>
              <h2>Lezione non ancora completata</h2>
              <p>
                Non hai portato a termine la mini-verifica. Puoi tornarci, oppure segnare tu la lezione come completata
                se conosci già l’argomento.
              </p>
              <div className="row">
                <button type="button" className="btn" onClick={() => goTo(2)}>
                  Fai la mini-verifica
                </button>
                <button type="button" className="btn ghost" onClick={markCompleted}>
                  Segna come completata
                </button>
              </div>
            </>
          )}
          <p>
            <b>Consiglio per dopo:</b> {lesson.advice}
          </p>
          <div className="row">
            {following && (
              <button
                type="button"
                className="btn primary"
                onClick={() => navigate({ name: 'lesson', id: following.id })}
              >
                Prossima lezione: {following.title}
              </button>
            )}
            {suggestedPiece && (
              <button
                type="button"
                className="btn"
                onClick={() => navigate({ name: 'practice', pieceId: suggestedPiece.id })}
              >
                Suona «{suggestedPiece.title}»
              </button>
            )}
            <button type="button" className="btn ghost" onClick={() => navigate({ name: 'dashboard' })}>
              Torna a Oggi
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
